import { createContext, useContext, type ReactNode } from 'react';

const Editing = createContext(false);

export function RecordGrid({
  editing,
  columns = 2,
  children,
  workflowField,
}: {
  editing: boolean;
  columns?: 2 | 3;
  children: ReactNode;
  workflowField?: string;
}) {
  return (
    <Editing.Provider value={editing}>
      <div className="record-grid" data-columns={columns} data-workflow-field={workflowField}>
        {children}
      </div>
    </Editing.Provider>
  );
}

export function RecordField({
  label,
  value,
  span,
  children,
}: {
  label: string;
  value?: ReactNode;
  span?: 2 | 'full';
  children?: ReactNode;
}) {
  const editing = useContext(Editing);
  return (
    <div className="record-grid-field" data-span={span}>
      {editing && children != null ? (
        children
      ) : (
        <dl>
          <dt>{label}</dt>
          <dd>{value == null || value === '' ? '—' : value}</dd>
        </dl>
      )}
    </div>
  );
}
