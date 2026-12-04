#pragma once
#include <platform/handler_error.hpp>

namespace logistics {

// Ожидаемая редакция не совпала с текущей: объект изменён параллельно.
class RevisionConflict final : public platform::ApiError<409> {
  public:
    RevisionConflict()
        : platform::ApiError<409>{
              "revision_conflict", "Объект изменён. Обновите карточку и повторите сохранение"} {}
};
}  // namespace logistics
