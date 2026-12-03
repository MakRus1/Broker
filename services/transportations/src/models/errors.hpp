#pragma once
#include <platform/handler_error.hpp>

namespace transportations {

class RevisionConflict final : public platform::ApiError<409> {
  public:
    RevisionConflict()
        : platform::ApiError<409>{"revision_conflict",
              "Перевозка изменилась. Обновите карточку и повторите сохранение"} {}
};
}  // namespace transportations
