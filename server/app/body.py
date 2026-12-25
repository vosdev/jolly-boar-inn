"""What every JSON object a client sends is held to before pydantic checks its fields.

Pydantic builds an error for each key it does not know, so an object of a hundred thousand
would hold a hundred thousand errors in the one process every room runs in.
"""

from typing import Any

from pydantic import BaseModel, ConfigDict, model_validator

# Enough for pydantic to name a typo or a field from another build.
SPARE_KEYS = 10


def few_keys(model: type[BaseModel], data: dict[str, Any]) -> dict[str, Any]:
    """``data``, or ``ValueError`` if it has far more keys than ``model`` has fields."""
    if len(data) > len(model.model_fields) + SPARE_KEYS:
        raise ValueError(f"{len(data)} keys, more than there are to send")
    return data


class Body(BaseModel):
    """A request body: unknown keys are refused."""

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def _few_keys(cls, data: Any) -> Any:
        return few_keys(cls, data) if isinstance(data, dict) else data
