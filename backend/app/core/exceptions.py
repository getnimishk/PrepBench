# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from fastapi import HTTPException, status

class ExamSimulatorException(Exception):
    def __init__(self, message: str):
        self.message = message
        super().__init__(self.message)

class ResourceNotFoundException(HTTPException):
    def __init__(self, resource_name: str, resource_id: str | int):
        super().__init__(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{resource_name} with ID '{resource_id}' not found."
        )

class InvalidExamStateException(HTTPException):
    def __init__(self, detail: str):
        super().__init__(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=detail
        )

class ConflictException(HTTPException):
    """The request is well formed but collides with something already stored.

    Its own class rather than a status_code argument on
    InvalidExamStateException: that one means "this operation does not make sense
    here" and is a 400 by definition. A name or certification already in use is a
    different thing -- the caller did nothing wrong, the resource is simply taken
    -- and a client retrying a 400 is wasting its time where a 409 tells it to
    change the value.
    """

    def __init__(self, detail: str):
        super().__init__(
            status_code=status.HTTP_409_CONFLICT,
            detail=detail
        )

class ImportValidationException(HTTPException):
    def __init__(self, detail: str, errors: list = None):
        super().__init__(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"message": detail, "errors": errors or []}
        )

class UnprocessableException(HTTPException):
    """The body is well formed JSON but breaks a rule only the server can check
    (a date against today's, a list against the stored set): a 422, as FastAPI's
    own validation gives for rules the schema can check."""

    def __init__(self, detail: str):
        super().__init__(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=detail
        )
