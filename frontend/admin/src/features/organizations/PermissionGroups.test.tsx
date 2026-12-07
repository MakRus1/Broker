import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PermissionGroups } from './PermissionGroups';

describe('права роли', () => {
  it('показывает неактивные права с кнопкой удаления', () => {
    const html = renderToStaticMarkup(
      <PermissionGroups
        permissions={[
          {
            id: 'shipments.read',
            name: 'Просмотр поставок',
            group: 'Логистика',
            dependencies: [],
          },
        ]}
        selected={['shipments.read', 'transportations.create']}
        busy={false}
        onChange={() => undefined}
      />,
    );
    expect(html).toContain('Неактивные разрешения');
    expect(html).toContain('<code>transportations.create</code>');
    expect(html).toContain('Убрать');
    expect(html).not.toContain('<code>shipments.read</code>');
  });
});
