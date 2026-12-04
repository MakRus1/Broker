// Курсор следующей страницы реестра (schemas/openapi/registry.yaml#/RegistryCursor).
// Фронт его не разбирает: получает в next_cursor и отправляет обратно без изменений.
export interface RegistryCursor {
  id: string;
  scope: string;
  text_value?: string;
  date_value?: string;
}
