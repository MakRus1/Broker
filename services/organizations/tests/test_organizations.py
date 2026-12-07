"""Права платформы и организации, выдача доступа и безопасные повторы создания."""

import asyncio
from uuid import uuid4

import pytest
from conftest import ORGANIZATION, OTHER_ORGANIZATION, insert_member

ADMIN = '/api/admin/organizations'


async def test_platform_creates_and_updates_organization(api, pgsql):
    body = {'id': str(uuid4()), 'name': '  Новая компания  '}
    organization = (await api.call(ADMIN + '/create', body, expected=201))['organization']
    assert organization == {**body, 'name': 'Новая компания', 'enabled': True, 'revision': 1}
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute(
            "SELECT permissions FROM organization_roles WHERE organization_id = %s"
            " AND id = 'administrator'",
            (body['id'],),
        )
        administrator = cursor.fetchone()[0]
        cursor.execute(
            "SELECT array_agg(code ORDER BY code) FROM permission_catalog"
            " WHERE scope = 'organization'"
        )
        assert administrator == cursor.fetchone()[0]
    assert {'sales.write', 'finance.read_invoices', 'contracts.write'} <= set(administrator)
    changed = await api.call(
        ADMIN + '/update',
        {
            'id': body['id'],
            'name': 'Переименованная компания',
            'enabled': False,
            'expected_revision': 1,
        },
    )
    assert changed['organization']['revision'] == 2
    await api.call(
        ADMIN + '/update',
        {
            'id': body['id'],
            'name': 'Устаревшая редакция',
            'enabled': True,
            'expected_revision': 1,
        },
        expected=409,
    )


@pytest.mark.parametrize('user', ['org-admin', 'viewer', 'other-admin'])
async def test_only_platform_can_create_or_list_all_organizations(api, user):
    await api.call(
        ADMIN + '/create', {'id': str(uuid4()), 'name': 'Запрещено'}, user=user, expected=403
    )
    await api.call(ADMIN + '/list', {}, user=user, expected=403)


@pytest.mark.parametrize(
    'user,organization,status',
    [
        ('org-admin', ORGANIZATION, 200),
        ('org-admin', OTHER_ORGANIZATION, 403),
        ('viewer', ORGANIZATION, 403),
        ('platform', OTHER_ORGANIZATION, 200),
    ],
)
async def test_members_are_visible_only_to_allowed_administrator(api, user, organization, status):
    await api.call(
        ADMIN + '/members/list', {'organization_id': organization}, user=user, expected=status
    )


async def test_me_returns_only_own_organizations(api):
    result = await api.call('/api/organizations/me', user='org-admin')
    assert result['platform_admin'] is False
    assert [item['id'] for item in result['organizations']] == [ORGANIZATION]
    assert result['managed_organization_ids'] == [ORGANIZATION]


@pytest.mark.parametrize(
    'user,permission,status',
    [
        ('viewer', 'shipments.read', 200),
        ('viewer', 'shipments.write', 403),
        ('org-admin', 'organizations.manage', 200),
        ('other-admin', 'shipments.read', 403),
    ],
)
async def test_access_is_scoped_to_membership_role(api, user, permission, status):
    await api.call(
        '/api/organizations/access',
        {
            'organization_id': ORGANIZATION,
            'permission': permission,
        },
        user=user,
        expected=status,
    )


@pytest.mark.parametrize('body', [{}, {'organization_id': ORGANIZATION}])
async def test_access_without_requested_permission_returns_effective_permissions(api, body):
    result = await api.call('/api/organizations/access', body, user='viewer')
    assert result['organization_id'] == ORGANIZATION
    assert 'shipments.read' in result['permissions']
    assert 'shipments.write' not in result['permissions']


async def test_last_administrator_cannot_be_disabled_or_demoted(api):
    for role, enabled in [('viewer', True), ('administrator', False)]:
        result = await api.call(
            ADMIN + '/members/update',
            {
                'organization_id': ORGANIZATION,
                'subject': 'org-admin',
                'expected_revision': 1,
                'role': role,
                'enabled': enabled,
            },
            user='org-admin',
            expected=409,
        )
        assert result['error'] == 'last_administrator'


async def test_parallel_demotions_keep_one_administrator(api, pgsql):
    # Проверка «последнего администратора» держится только на блокировке организации.
    with pgsql['organizations'].cursor() as cursor:
        insert_member(cursor, ORGANIZATION, 'second-admin', 'administrator')

    async def demote(subject, revision):
        status, body = await api.call(ADMIN + '/members/update', {
            'organization_id': ORGANIZATION, 'subject': subject, 'expected_revision': revision,
            'role': 'viewer', 'enabled': True,
        }, expected=None)
        return status if status == 200 else (status, body['error'])

    for _ in range(10):
        with pgsql['organizations'].cursor() as cursor:
            cursor.execute(
                "UPDATE memberships SET role = 'administrator' "
                "WHERE organization_id = %s AND subject IN ('org-admin', 'second-admin') "
                'RETURNING subject, revision',
                (ORGANIZATION,),
            )
            revisions = dict(cursor.fetchall())
        results = await asyncio.gather(*(demote(subject, revision) for subject, revision in revisions.items()))
        assert sorted(results, key=str) == [(409, 'last_administrator'), 200]
        with pgsql['organizations'].cursor() as cursor:
            cursor.execute(
                "SELECT count(*) FROM memberships WHERE organization_id = %s AND role = 'administrator'",
                (ORGANIZATION,),
            )
            assert cursor.fetchone()[0] == 1


async def test_read_and_check_do_not_wait_for_organization_lock(api, pgsql):
    # Списки и межсервисная проверка прав не должны ждать изменений состава администраторов.
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute('BEGIN')
        cursor.execute('SELECT 1 FROM organizations WHERE id = %s FOR UPDATE', (ORGANIZATION,))
        try:
            calls = [
                api.call('/api/organizations/administration/check', {'organization_id': ORGANIZATION}, user='org-admin'),
                api.call(ADMIN + '/roles/list', {'organization_id': ORGANIZATION}, user='org-admin'),
                api.call(ADMIN + '/members/list', {'organization_id': ORGANIZATION}, user='org-admin'),
            ]
            await asyncio.wait_for(asyncio.gather(*calls), timeout=5)
        finally:
            cursor.execute('ROLLBACK')


async def test_disabling_membership_revokes_access_without_disabling_other_organizations(api):
    await api.call(
        ADMIN + '/members/update',
        {
            'organization_id': ORGANIZATION,
            'subject': 'viewer',
            'expected_revision': 1,
            'role': 'viewer',
            'enabled': False,
        },
        user='org-admin',
    )
    await api.call(
        '/api/organizations/access', {'permission': 'shipments.read'}, user='viewer', expected=403
    )
    await api.call('/api/organizations/access', {}, user='viewer', expected=403)
    await api.call(
        '/api/organizations/access', {'permission': 'shipments.read'}, user='other-admin'
    )


def new_member():
    return {
        'organization_id': ORGANIZATION,
        'request_id': str(uuid4()),
        'username': 'new-employee',
        'last_name': 'Иванов',
        'first_name': 'Иван',
        'middle_name': 'Иванович',
        'email': 'employee@example.test',
        'temporary_password': 'temporary-test-password',
        'role': 'operator',
    }


async def test_create_user_and_membership_replay_keeps_password_out_of_database(
    api, identity_provider, pgsql
):
    body = new_member()
    first = await api.call(ADMIN + '/members/create', body, user='org-admin', expected=201)
    replay = await api.call(ADMIN + '/members/create',
        {**body, 'request_id': body['request_id'].upper(), 'organization_id': body['organization_id'].upper()},
        user='org-admin', expected=201)
    assert replay == first
    assert first['member']['display_name'] == 'Иванов Иван Иванович'
    assert first['member']['last_name'] == 'Иванов'
    assert first['member']['first_name'] == 'Иван'
    assert first['member']['middle_name'] == 'Иванович'
    stored = identity_provider['users']['new-employee']
    assert stored['lastName'] == 'Иванов'
    assert stored['firstName'] == 'Иван'
    assert stored['attributes']['middle_name'] == ['Иванович']
    assert identity_provider['calls'] == ['POST', 'GET']
    assert identity_provider['users']['new-employee']['credentials'][0]['temporary'] is True
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute('SELECT payload::TEXT FROM user_provisioning')
        assert body['temporary_password'] not in str(cursor.fetchall())
        cursor.execute('SELECT request::TEXT, snapshot::TEXT FROM change_log')
        assert body['temporary_password'] not in str(cursor.fetchall())
        cursor.execute(
            "SELECT log.revision FROM change_log AS log "
            "JOIN user_identities AS identity ON identity.profile_id = log.entity_id "
            "WHERE log.entity = 'member' AND log.action = 'create_member' "
            "AND identity.subject = %s",
            (first['member']['subject'],),
        )
        assert cursor.fetchall() == [(first['member']['revision'],)]
    await api.call(
        ADMIN + '/members/create', {**body, 'role': 'administrator'}, user='org-admin', expected=409
    )


async def test_existing_account_password_is_never_overwritten(api, identity_provider):
    identity_provider['users']['new-employee'] = {
        'id': str(uuid4()),
        'username': 'new-employee',
        'enabled': True,
        'firstName': 'Уже существующий сотрудник',
        'email': 'existing@example.test',
    }
    await api.call(ADMIN + '/members/create', new_member(), user='org-admin', expected=409)
    assert 'credentials' not in identity_provider['users']['new-employee']
    added = await api.call(
        ADMIN + '/members/add',
        {
            'organization_id': ORGANIZATION,
            'username': 'new-employee',
            'role': 'viewer',
        },
        user='org-admin',
        expected=201,
    )
    assert added['member']['display_name'] == 'Уже существующий сотрудник'


async def test_cross_organization_create_does_not_call_identity_provider(api, identity_provider):
    await api.call(
        ADMIN + '/members/create',
        {
            **new_member(),
            'organization_id': OTHER_ORGANIZATION,
        },
        user='org-admin',
        expected=403,
    )
    assert identity_provider['calls'] == []


async def test_provider_outage_can_be_retried_with_same_request(api, identity_provider):
    body = new_member()
    identity_provider['unavailable'] = True
    await api.call(ADMIN + '/members/create', body, user='org-admin', expected=503)
    identity_provider['unavailable'] = False
    await api.call(ADMIN + '/members/create', body, user='org-admin', expected=201)


async def test_custom_role_updates_permissions_for_all_assigned_members(api, identity_provider):
    body = {
        'organization_id': ORGANIZATION,
        'id': 'custom-logistician',
        'name': 'Логист',
        'description': 'Без изменения контрагентов',
        'permissions': [
            'organizations.read_employees',
            'shipments.read',
            'transport_locations.read',
            'shipments.write',
            'counterparties.read',
        ],
    }
    role = (await api.call(ADMIN + '/roles/create', body, user='org-admin', expected=201))['role']
    assert role['permissions'] == body['permissions']
    identity_provider['users']['employee'] = {
        'id': 'employee',
        'username': 'employee',
        'firstName': 'Сотрудник',
        'email': 'employee@example.test',
        'enabled': True,
    }
    await api.call(
        ADMIN + '/members/add',
        {'organization_id': ORGANIZATION, 'username': 'employee', 'role': 'custom-logistician'},
        user='org-admin',
        expected=201,
    )
    await api.call('/api/organizations/access', {'permission': 'shipments.write'}, user='employee')
    await api.call(
        '/api/organizations/access',
        {'permission': 'counterparties.write'},
        user='employee',
        expected=403,
    )
    await api.call(
        ADMIN + '/roles/update',
        {
            **body,
            'permissions': [
                'counterparties.read',
                'organizations.read_employees',
                'shipments.read',
                'transport_locations.read',
            ],
            'expected_revision': role['revision'],
        },
        user='org-admin',
    )
    await api.call(
        '/api/organizations/access',
        {'permission': 'shipments.write'},
        user='employee',
        expected=403,
    )
    await api.call('/api/organizations/access', {'permission': 'shipments.read'}, user='employee')


@pytest.mark.parametrize(
    'permission',
    [
        'configs.read',
        'configs.write',
        'configs.approve',
        'platform.admin',
        'shipments.ensure_created',
    ],
)
async def test_organization_roles_cannot_grant_platform_permissions(api, permission):
    await api.call(
        ADMIN + '/roles/create',
        {
            'organization_id': ORGANIZATION,
            'id': 'escalation',
            'name': 'Запрещено',
            'description': '',
            'permissions': [permission],
        },
        user='org-admin',
        expected=400,
    )


async def test_roles_are_isolated_and_cannot_remove_last_administrator(api):
    await api.call(
        ADMIN + '/roles/list',
        {'organization_id': OTHER_ORGANIZATION},
        user='org-admin',
        expected=403,
    )
    await api.call(
        ADMIN + '/roles/create',
        {
            'organization_id': OTHER_ORGANIZATION,
            'id': 'foreign',
            'name': 'Чужая роль',
            'description': '',
            'permissions': [
                'counterparties.read',
                'organizations.read_employees',
                'shipments.read',
                'transport_locations.read',
            ],
        },
        user='org-admin',
        expected=403,
    )
    await api.call(
        ADMIN + '/roles/update',
        {
            'organization_id': ORGANIZATION,
            'id': 'administrator',
            'name': 'Без управления',
            'description': '',
            'permissions': [
                'counterparties.read',
                'organizations.read_employees',
                'shipments.read',
                'transport_locations.read',
            ],
            'expected_revision': 1,
        },
        user='org-admin',
        expected=409,
    )


async def test_write_permission_requires_read(api):
    await api.call(
        ADMIN + '/roles/create',
        {
            'organization_id': ORGANIZATION,
            'id': 'missing-read',
            'name': 'Без чтения',
            'description': '',
            'permissions': ['shipments.write'],
        },
        user='org-admin',
        expected=400,
    )


@pytest.mark.parametrize('email', ['a@@example.test', 'a@example', 'a@.test', 'a b@example.test'])
async def test_create_employee_rejects_invalid_email(api, email):
    await api.call(
        ADMIN + '/members/create', {**new_member(), 'email': email}, user='org-admin', expected=400
    )


@pytest.mark.parametrize('middle', [None, '   '])
async def test_middle_name_is_optional(api, identity_provider, middle):
    body = {**new_member(), 'middle_name': middle}
    member = (await api.call(ADMIN + '/members/create', body, user='org-admin', expected=201))[
        'member'
    ]
    assert member['middle_name'] is None
    assert member['display_name'] == 'Иванов Иван'


@pytest.mark.parametrize('field', ['last_name', 'first_name'])
async def test_names_cannot_be_blank(api, identity_provider, field):
    await api.call(
        ADMIN + '/members/create', {**new_member(), field: '  '}, user='org-admin', expected=400
    )
    assert identity_provider['calls'] == []


@pytest.mark.parametrize('attribute', [['Иванович', 'Петрович'], 'Иванович', [123]])
async def test_invalid_middle_name_from_provider_is_not_silently_discarded(
    api, identity_provider, attribute
):
    identity_provider['users']['employee'] = {
        'id': 'employee',
        'username': 'employee',
        'enabled': True,
        'firstName': 'Иван',
        'lastName': 'Иванов',
        'email': 'employee@example.test',
        'attributes': {'middle_name': attribute},
    }
    await api.call(
        ADMIN + '/members/add',
        {
            'organization_id': ORGANIZATION,
            'username': 'employee',
            'role': 'operator',
        },
        user='org-admin',
        expected=503,
    )


async def test_manual_profile_update_changes_all_memberships(api, mockserver, pgsql):
    @mockserver.handler('/admin/realms/broker/users/viewer')
    def unavailable(request):
        return mockserver.make_response(status=503)

    with pgsql['organizations'].cursor() as cursor:
        insert_member(cursor, OTHER_ORGANIZATION, 'viewer', 'viewer', name='Устаревшее ФИО')
    employees = await api.call('/api/organizations/employees/list',
                               {'organization_id': OTHER_ORGANIZATION, 'subject': 'viewer'}, user='other-admin')
    assert employees['items'] == [{'subject': 'viewer', 'display_name': 'viewer', 'username': 'viewer'}]

    body = {
        'organization_id': ORGANIZATION,
        'subject': 'viewer',
        'last_name': ' Иванов ',
        'first_name': ' Иван ',
        'middle_name': 'Иванович',
    }
    await api.call(
        ADMIN + '/members/update-profile',
        {**body, 'organization_id': OTHER_ORGANIZATION},
        user='org-admin',
        expected=403,
    )
    member = (await api.call(ADMIN + '/members/update-profile', body, user='org-admin'))['member']
    assert member['display_name'] == 'Иванов Иван Иванович'
    assert member['revision'] == 2
    for organization, admin in [(ORGANIZATION, 'org-admin'), (OTHER_ORGANIZATION, 'other-admin')]:
        employees = await api.call('/api/organizations/employees/list',
                                   {'organization_id': organization, 'subject': 'viewer'}, user=admin)
        assert employees['items'] == [{'subject': 'viewer', 'display_name': 'Иванов Иван Иванович', 'username': 'viewer'}]
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute(
            """SELECT p.display_name, p.last_name, p.first_name, p.middle_name
               FROM user_profiles p JOIN user_identities i ON i.profile_id = p.id
               WHERE i.subject = 'viewer'"""
        )
        assert cursor.fetchall() == [('Иванов Иван Иванович', 'Иванов', 'Иван', 'Иванович')]
    cleared = (await api.call(ADMIN + '/members/update-profile', {**body, 'middle_name': None}))[
        'member'
    ]
    assert cleared['display_name'] == 'Иванов Иван'
    assert cleared['middle_name'] is None
    assert unavailable.times_called == 0


@pytest.mark.parametrize(
    'user,organization,expected',
    [
        ('viewer', ORGANIZATION, 200),
        ('viewer', OTHER_ORGANIZATION, 403),
        ('other-admin', ORGANIZATION, 403),
    ],
)
async def test_employee_lookup_is_scoped_and_excludes_private_fields(
    api, user, organization, expected
):
    response = await api.call(
        '/api/organizations/employees/list',
        {'organization_id': organization},
        user=user,
        expected=expected,
    )
    if expected == 200:
        assert {item['subject'] for item in response['items']} == {'org-admin', 'viewer'}
        assert all(set(item) == {'subject', 'display_name', 'username'} for item in response['items'])


async def test_disabled_employee_is_not_available_for_assignment(api, pgsql):
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("UPDATE memberships SET enabled = FALSE WHERE subject = 'org-admin'")
    result = await api.call(
        '/api/organizations/employees/list',
        {'organization_id': ORGANIZATION, 'subject': 'org-admin'},
        user='viewer',
    )
    assert result['items'] == []


async def test_employee_lookup_returns_login_separately_from_name(api, pgsql):
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("UPDATE memberships SET username = 'ivanov' WHERE subject = 'viewer'")
        cursor.execute("""UPDATE user_profiles SET display_name = 'Иванов Иван Иванович'
                          WHERE id IN (SELECT profile_id FROM user_identities WHERE subject = 'viewer')""")

    result = await api.call(
        '/api/organizations/employees/list',
        {'organization_id': ORGANIZATION, 'subject': 'viewer'},
        user='viewer',
    )
    assert result['items'] == [{
        'subject': 'viewer',
        'display_name': 'Иванов Иван Иванович',
        'username': 'ivanov',
    }]


async def test_employee_search_filters_name_subject_and_limit(api):
    result = await api.call(
        '/api/organizations/employees/list',
        {'organization_id': ORGANIZATION, 'query': 'view', 'limit': 1},
        user='viewer',
    )
    assert result['items'] == [{'subject': 'viewer', 'display_name': 'viewer', 'username': 'viewer'}]
    missing = await api.call(
        '/api/organizations/employees/list',
        {'organization_id': ORGANIZATION, 'subject': 'other-admin'},
        user='viewer',
    )
    assert missing['items'] == []


@pytest.mark.parametrize(
    'user,organization,expected',
    [
        ('platform', ORGANIZATION, 200),
        ('org-admin', ORGANIZATION, 200),
        ('viewer', ORGANIZATION, 403),
        ('org-admin', OTHER_ORGANIZATION, 403),
    ],
)
async def test_administration_check_uses_target_organization(api, user, organization, expected):
    await api.call(
        '/api/organizations/administration/check',
        {'organization_id': organization},
        user=user,
        expected=expected,
    )


async def test_platform_admin_can_search_employees_in_selected_organization(api):
    result = await api.call('/api/organizations/employees/list', {'organization_id': ORGANIZATION}, user='platform')
    assert any(item['subject'] == 'org-admin' for item in result['items'])
    await api.call('/api/organizations/employees/list', {'organization_id': str(uuid4())}, user='platform', expected=403)


async def test_membership_check_does_not_replace_permission_check(api):
    membership = await api.call(
        '/api/organizations/membership/get', {'organization_id': ORGANIZATION}, user='viewer'
    )
    assert membership == {'organization_id': ORGANIZATION}
    await api.call(
        '/api/organizations/access',
        {'organization_id': ORGANIZATION, 'permission': ''},
        user='viewer',
        expected=400,
    )
    await api.call(
        '/api/organizations/access',
        {'organization_id': ORGANIZATION, 'permission': 'shipments.write'},
        user='viewer',
        expected=403,
    )
    await api.call(
        '/api/organizations/membership/get',
        {'organization_id': ORGANIZATION},
        user='other-admin',
        expected=403,
    )


async def test_disabled_member_cannot_read_personal_preferences(api):
    await api.call(
        ADMIN + '/members/update',
        {
            'organization_id': ORGANIZATION,
            'subject': 'viewer',
            'role': 'viewer',
            'enabled': False,
            'expected_revision': 1,
        },
        user='org-admin',
    )
    await api.call(
        '/api/organizations/membership/get',
        {'organization_id': ORGANIZATION},
        user='viewer',
        expected=403,
    )


@pytest.mark.parametrize('response', [
    'not json: test-management-token',
    '{}',
    '[{}, {}]',
    '[{"enabled": true}]',
])
async def test_invalid_keycloak_lookup_is_safe(api, mockserver, response):
    @mockserver.handler('/admin/realms/broker/users')
    def invalid(request):
        return mockserver.make_response(response=response, status=200)

    result = await api.call(
        ADMIN + '/members/add',
        {'organization_id': ORGANIZATION, 'username': 'employee', 'role': 'operator'},
        user='org-admin', expected=503,
    )
    assert result['error'] == 'identity_provider_unavailable'
    assert 'test-management-token' not in str(result)


async def test_missing_member_has_no_profile_update(api, pgsql):
    result = await api.call(
        ADMIN + '/members/update-profile',
        {'organization_id': ORGANIZATION, 'subject': 'other-admin', 'last_name': 'New', 'first_name': 'Name'},
        user='org-admin', expected=404,
    )
    assert result['error'] == 'member_not_found'
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("SELECT count(*) FROM change_log WHERE action='update_member_profile'")
        assert cursor.fetchone()[0] == 0


async def test_profile_returns_only_current_users_name(api):
    assert await api.call('/api/organizations/profile', user='viewer') == {'display_name': 'viewer'}
    assert await api.call('/api/organizations/profile') == {}


async def test_employee_logs_mask_name_and_search(api, service_client, auth_key):
    import json

    token = auth_key.token('org-admin', claims={'azp': 'broker-web', 'aud': 'broker-logistics'})
    path = '/api/organizations/employees/list'
    request = {'organization_id': ORGANIZATION, 'query': 'viewer', 'limit': 2}

    async with service_client.capture_logs() as capture:
        response = await api.call(path, request, user='org-admin')
        invalid = await service_client.post(
            path,
            data='{"query":"unparsed-name"',
            headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'},
        )
    assert response['items'] == [{'subject': 'viewer', 'display_name': 'viewer', 'username': 'viewer'}]
    assert invalid.status == 400
    records = capture.select(meta_type=path)
    incoming = [record['body'] for record in records if record.get('_type') == 'request']
    outgoing = [record['body'] for record in records if record.get('_type') == 'response']
    assert '<body omitted>' in incoming
    assert any(json.loads(body) == {**request, 'query': '***'}
               for body in incoming if body.startswith('{'))
    assert any(json.loads(body) == {'items': [{'subject': 'viewer', 'display_name': '***', 'username': 'viewer'}]}
               for body in outgoing if body.startswith('{'))


async def test_sales_role_can_read_references_without_operational_data(api, pgsql):
    permissions = [
        'sales.read', 'sales.write', 'counterparties.read', 'organizations.read_employees',
        'transport_locations.read', 'finance.read_financial_labels',
        'finance.read_calculation_settings',
    ]
    role = (await api.call(ADMIN + '/roles/create', {
        'organization_id': ORGANIZATION, 'id': 'sales-reference-reader',
        'name': 'Менеджер продаж', 'description': '', 'permissions': permissions,
    }, user='org-admin', expected=201))['role']
    with pgsql['organizations'].cursor() as cursor:
        insert_member(cursor, ORGANIZATION, 'sales-manager', role['id'])
    for permission in permissions:
        await api.call('/api/organizations/access', {
            'organization_id': ORGANIZATION, 'permission': permission,
        }, user='sales-manager')
    for permission in ('finance.read_service_charges', 'finance.read_invoices',
                       'finance.read_payments', 'shipments.read', 'shipments.write',
                       'transportations.read'):
        await api.call('/api/organizations/access', {
            'organization_id': ORGANIZATION, 'permission': permission,
        }, user='sales-manager', expected=403)
