-- Переименование прав: пара «прежний код → новый код», уже перенесённая в роли и платформенные
-- назначения. Перенос выполняется один раз, поэтому повторный деплой не возвращает право,
-- которое администратор потом снял с роли.
CREATE TABLE permission_replacements (
    old_code TEXT NOT NULL,
    new_code TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (old_code, new_code)
);
