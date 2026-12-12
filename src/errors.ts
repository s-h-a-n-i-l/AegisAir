/** Thrown when an outbound call would violate the air-gap posture. */
export class AirGapViolationError extends Error {
  readonly code = "airgap_violation" as const;

  constructor(message = "Outbound network is forbidden by the air-gap posture.") {
    super(message);
    this.name = "AirGapViolationError";
  }
}

/** Outbound transport refusal. Raised before DNS, proxy selection, or sockets. */
export class OfflineTransportError extends AirGapViolationError {
  constructor(message = "Outbound network is forbidden in strict-airgap.") {
    super(message);
    this.name = "OfflineTransportError";
  }
}
