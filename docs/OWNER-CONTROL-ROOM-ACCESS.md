# Control Room paired-device access

The Abbie Control Room summary endpoint is available to any Abbie Android
device that has completed the trusted pairing flow and presents a valid
cryptographically signed request.

There is no separate owner-device allowlist or `SPI_TECH_OWNER_DEVICE_IDS`
environment variable to configure. Pairing itself establishes authorization
for the Control Room.

Pairing security remains enabled:
- The device must have a completed pairing record in the backend database.
- Each request must be signed by that device's registered private key.
- Expired requests, invalid signatures, revoked devices and replayed nonces
  are rejected.

To authorize another device, complete the normal trusted pairing flow. To
remove access from a device, revoke its pairing record through the existing
device administration process. Do not treat an uncompleted pairing request as
an authorized device.
