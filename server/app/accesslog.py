"""Keep query strings out of uvicorn's log (section 7 of ideas/architecture.md).

uvicorn logs ``'%s - "%s %s HTTP/%s" %d'`` with the full path, query string included,
as the third argument. A websocket goes to its error logger instead, accepted or refused,
as ``'%s - "WebSocket %s" ...'`` with the path second. This filter truncates that argument
at the first ``?``.
"""

import logging


class StripQueryString(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if not isinstance(args, tuple):
            return True
        if str(record.msg).startswith('%s - "WebSocket'):
            at = 1
        elif len(args) == 5:
            at = 2
        else:
            return True
        if len(args) > at and isinstance(path := args[at], str):
            record.args = (*args[:at], path.partition("?")[0], *args[at + 1 :])
        return True


_FILTER = StripQueryString()


def install() -> None:
    for name in ("uvicorn.access", "uvicorn.error"):
        logging.getLogger(name).addFilter(_FILTER)
