#!/usr/bin/env python3
"""Подготовка и установка личного K3s staging с явным выбором контекста."""

import argparse
import base64
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import yaml

from staging_manifest import ROOT, SERVICES, render


def apply(directory, context, services=None, infrastructure=None):
    if services is not None and (
        len(set(services)) != len(services)
        or any(name not in SERVICES for name in services)
        or (not services and not infrastructure)
    ):
        raise ValueError('Неверный, повторяющийся или пустой выбор сервисов')
    services_available = (
        tuple(json.loads((directory / 'release.json').read_text())['images'])
        if (directory / 'release.json').exists()
        else tuple(
            obj['metadata']['labels']['broker/service']
            for obj in yaml.safe_load_all((directory / 'services.yaml').read_text())
            if obj and obj['kind'] == 'Deployment'
        )
    )
    if infrastructure is None:
        infrastructure = services is None
    if services is None:
        services = list(services_available)
    if len(set(services)) != len(services) or set(services) - set(services_available):
        raise ValueError('Неверный или повторяющийся сервис')
    if not services and not infrastructure:
        raise ValueError('Не выбраны сервисы или инфраструктура')
    migration_path = directory / 'postgres-migration.json'
    migration = json.loads(migration_path.read_text()) if migration_path.exists() else None
    if migration and migration['phase'] != 'activated':
        if migration['phase'] != 'imported':
            raise ValueError('Перенос PostgreSQL не завершён: проверьте postgres-migration.json')
        if not infrastructure or set(services) != set(services_available):
            raise ValueError('Первый деплой после переноса PostgreSQL требует Deploy all с включённой инфраструктурой')
    with tempfile.TemporaryDirectory(prefix='broker-selected-') as temporary:
        paths, jobs = {}, []
        for phase in ('services', 'migrations'):
            objects = list(yaml.safe_load_all((directory / f'{phase}.yaml').read_text()))
            selected = []
            for obj in objects:
                if obj is None:
                    continue
                owner = obj['metadata'].get('labels', {}).get('broker/service')
                if owner not in services_available:
                    raise ValueError(
                        'Манифест без broker/service: повторите render новой версией'
                    )
                if owner in services:
                    selected.append(obj)
                    if obj['kind'] == 'Job':
                        jobs.append(obj['metadata']['name'])
            path = Path(temporary) / f'selected-{phase}.yaml'
            path.write_text(yaml.safe_dump_all(selected, sort_keys=False))
            path.chmod(0o600)
            paths[phase] = path if selected else None
        _apply(directory, context, services, infrastructure, paths, jobs)
    if migration and migration['phase'] == 'imported':
        from staging_manifest import private_write

        migration['phase'] = 'activated'
        private_write(migration_path, json.dumps(migration, indent=2) + '\n')


def _apply(directory, context, services, infrastructure, paths, jobs):
    plan = json.loads((directory / 'plan.json').read_text())
    kubectl = ['kubectl', '--context', context]

    def run(*args):
        subprocess.run([*kubectl, *args], check=True)

    version = subprocess.run(
        [*kubectl, 'version', '-o', 'json'], check=True, text=True, capture_output=True
    )
    actual = json.loads(version.stdout)['serverVersion']['gitVersion']
    if actual != plan['kubernetes_version']:
        raise ValueError(f'Кластер {actual} не соответствует {plan["kubernetes_version"]}')
    from staging_postgres import install, wait, check_credentials

    ns = ['-n', plan['namespace']]
    database_owners = (
        plan['database_owners']
        if infrastructure
        else [name for name in plan['database_owners'] if name in services]
    )
    databases = [
        obj
        for obj in yaml.safe_load_all((directory / 'databases.yaml').read_text())
        if obj['metadata']['labels']['broker/database'] in database_owners
    ]
    check_credentials([*kubectl, *ns], databases)
    previous = subprocess.run(
        [*kubectl, *ns, 'get', 'statefulset', 'postgres', '--ignore-not-found', '-o', 'json'],
        check=True,
        text=True,
        capture_output=True,
    )
    if previous.stdout.strip() and json.loads(previous.stdout)['spec'].get('replicas', 1):
        raise ValueError(
            'Сначала выполните scripts/staging_postgres_migrate.py: существующая БД ещё общая'
        )
    if infrastructure:
        run(
            'apply',
            '--server-side',
            '--field-manager=broker-staging',
            '--force-conflicts',
            '-f',
            str(directory / 'namespace.yaml'),
        )
        install(ROOT, kubectl, environment=plan['environment'])
        if plan.get('lan'):
            from staging_lan import initialize

            initialize(ROOT, directory, context, environment=plan['environment'])
        run(
            'apply',
            '--server-side',
            '--field-manager=broker-staging',
            '--force-conflicts',
            '-f',
            str(directory / 'infrastructure.yaml'),
        )
    ns = ['-n', plan['namespace']]
    if databases:
        subprocess.run(
            [*kubectl, 'apply', '--server-side', '--field-manager=broker-staging', '-f', '-'],
            input=yaml.safe_dump_all(databases, sort_keys=False),
            text=True,
            check=True,
        )
    wait([*kubectl, *ns], database_owners)
    run(*ns, 'rollout', 'status', 'deployment/keycloak', '--timeout=300s')
    if infrastructure and plan.get('lan'):
        from staging_lan import NAMES, sync_keycloak

        run(
            'apply',
            '--server-side',
            '--field-manager=broker-staging',
            '--force-conflicts',
            '-f',
            str(directory / 'monitoring.yaml'),
        )
        run(*ns, 'rollout', 'status', 'deployment/kube-state-metrics', '--timeout=300s')
        sync_keycloak(context, plan['namespace'], plan['admin_origin'], plan['web_origin'])
        for name in NAMES:
            run(*ns, 'rollout', 'status', f'deployment/{name}', '--timeout=300s')
    from openapi_gen.service_accounts import load as load_accounts

    account_services = {account['service'] for account in load_accounts(ROOT).values()}
    if infrastructure or account_services.intersection(services):
        from organization_identity import configure_cluster

        configure_cluster(
            context,
            plan['namespace'],
            state_dir=directory,
            services=None if infrastructure else services,
            configure_users=infrastructure or 'organizations' in services,
        )
    if paths['migrations']:
        run(
            'apply',
            '--server-side',
            '--field-manager=broker-staging',
            '--force-conflicts',
            '-f',
            str(paths['migrations']),
        )
    for name in jobs:
        run(*ns, 'wait', '--for=condition=complete', f'job/{name}', '--timeout=180s')
    from permission_catalog import sync as sync_permissions

    deployments = (
        list(yaml.safe_load_all(paths['services'].read_text())) if paths['services'] else []
    )
    # Каталог прав сервиса лежит в аннотации его Deployment; откат берёт его из снимка.
    permission_catalogs = {
        obj['metadata']['name'].replace('-', '_'): json.loads(
            obj['spec']['template']['metadata']['annotations']['broker/permissions']
        )
        for obj in deployments
        if obj and obj['kind'] == 'Deployment'
    }
    # При первом переходе на API сначала обновляем его поставщика.
    if 'organizations' in services:
        organization_objects = [obj for obj in deployments if obj and obj['metadata'].get('labels', {}).get('broker/service') == 'organizations']
        subprocess.run([*kubectl, *ns, 'apply', '--server-side', '--field-manager=broker-staging', '--force-conflicts', '-f', '-'], input=yaml.safe_dump_all(organization_objects, sort_keys=False), text=True, check=True)
        run(*ns, 'rollout', 'status', 'deployment/organizations', '--timeout=300s')
    permission_secret = (directory / 'permission-publisher-secret').read_text().strip()
    # Новые права появляются до раскатки сервиса; удаляемые продолжают действовать, пока
    # раскатываются старые поды. Права других сервисов не меняются.
    for service in sorted(services):
        sync_permissions([*kubectl, *ns], permission_catalogs[service], permission_secret,
                         remove_missing=False)
    if {'web_bff', 'admin_bff'} & set(services):
        from localization_catalog import configure_cluster as register_localization

        if 'localization' in services:
            source_objects = [obj for obj in deployments if obj and obj['metadata'].get('labels', {}).get('broker/service') == 'localization']
            subprocess.run([*kubectl, *ns, 'apply', '--server-side', '--field-manager=broker-staging', '-f', '-'], input=yaml.safe_dump_all(source_objects, sort_keys=False), text=True, check=True)
            run(*ns, 'rollout', 'status', 'deployment/localization', '--timeout=300s')
        register_localization([*kubectl, *ns], json.loads((directory / 'localization.json').read_text()),
                              (directory / 'localization-publisher-secret').read_text().strip())
    if paths['services']:
        run(
            'apply',
            '--server-side',
            '--field-manager=broker-staging',
            '--force-conflicts',
            '-f',
            str(paths['services']),
        )
    for name in services:
        run(*ns, 'rollout', 'status', f'deployment/{name.replace("_", "-")}', '--timeout=300s')
    # Раскатка прошла: права, которых нет в новых каталогах, перестают действовать.
    # Если раскатка упала, сюда не доходим и старые поды продолжают работать с прежними правами.
    from permission_catalog import report_incomplete_roles

    for service in sorted(services):
        report_incomplete_roles(service, sync_permissions(
            [*kubectl, *ns], permission_catalogs[service], permission_secret,
            remove_missing=True))
    if plan.get('lan'):
        if not infrastructure:
            from staging_monitoring import refresh

            refresh(directory, context, plan['namespace'])
        subprocess.run(
            [
                sys.executable,
                str(Path(__file__).resolve().parents[1] / 'tools/staging/check.py'),
                '--context',
                context,
                '--namespace',
                plan['namespace'],
            ],
            check=True,
        )
    run(*ns, 'get', 'pods,pvc')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    render_parser = commands.add_parser('render')
    render_parser.add_argument('--environment', default='staging')
    render_parser.add_argument('--release', type=Path, required=True)
    render_parser.add_argument('--output', type=Path, default=ROOT / '.staging')
    apply_parser = commands.add_parser('apply')
    apply_parser.add_argument('--output', type=Path, default=ROOT / '.staging')
    apply_parser.add_argument('--context', required=True)
    apply_parser.add_argument('--service', action='append', choices=SERVICES)
    apply_parser.add_argument('--infrastructure', action='store_true')
    apply_parser.add_argument('--infra-only', action='store_true')
    args = parser.parse_args()
    if args.command == 'render':
        release = json.loads(args.release.read_text())
        revision = subprocess.run(
            ['git', '-C', str(ROOT), 'rev-parse', 'HEAD'],
            check=True,
            text=True,
            capture_output=True,
        ).stdout.strip()
        if release.get('revision') != revision:
            raise ValueError('Checkout репозитория не соответствует revision в release.json')
        render(release, args.output, environment=args.environment)
        print(
            f'Манифесты подготовлены: {args.output}. Каталог содержит секреты; не коммитьте его.'
        )
    else:
        if args.infra_only and args.service:
            parser.error('--infra-only несовместим с --service')
        selected = [] if args.infra_only else args.service
        include_infrastructure = args.infrastructure or args.infra_only or args.service is None
        apply(args.output, args.context, selected, include_infrastructure)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, subprocess.CalledProcessError) as exc:
        raise SystemExit(str(exc))
