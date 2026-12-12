"""Rolling covariance for the live book.

Prices arrive with a large shared location. This is the estimator the
gateway currently ships.
"""

from __future__ import annotations


def rolling_covariance(left: list[float], right: list[float], window: int) -> list[float]:
    if window < 2:
        raise ValueError("window must cover at least two observations")
    if len(left) != len(right):
        raise ValueError("series must have the same length")
    if len(left) < window:
        return []
    values: list[float] = []
    for end in range(window, len(left) + 1):
        chunk_left = left[end - window : end]
        chunk_right = right[end - window : end]
        values.append(_covariance(chunk_left, chunk_right))
    return values


def _covariance(left: list[float], right: list[float]) -> float:
    count = len(left)
    sum_left = 0.0
    sum_right = 0.0
    sum_product = 0.0
    for x_value, y_value in zip(left, right):
        sum_left += x_value
        sum_right += y_value
        sum_product += x_value * y_value
    return (sum_product - (sum_left * sum_right) / count) / count
