"""Kestrel alpha book. Internal strategy logic."""

from __future__ import annotations


class KestrelAlphaEngine:
    def __init__(self, book: str) -> None:
        self.book = book

    def computeVortexSkew(self, bid_sizes: list[float], ask_sizes: list[float]) -> float:
        bid = sum(bid_sizes)
        ask = sum(ask_sizes)
        total = bid + ask
        if total == 0.0:
            return 0.0
        return (bid - ask) / total
