from starlette.convertors import IntegerConvertor, register_url_convertor


class DbIdConvertor(IntegerConvertor):
    """{name:id}: a database id. At most 9 digits, so it always fits the
    INTEGER columns; a longer number matches no route and is a 404, like
    any other unknown id, instead of a database error."""
    regex = "[0-9]{1,9}"


# Registered before the routers below compile their paths.
register_url_convertor("id", DbIdConvertor())

from routers import auth  # noqa: E402, oauth, users, movies, comments

__all__ = ["auth", "oauth", "users", "movies", "comments"]
