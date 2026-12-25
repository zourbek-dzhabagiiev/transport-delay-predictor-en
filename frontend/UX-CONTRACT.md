# Dispatcher panel behavior

Sources: [API contract](docs/api-contract.md), [order of work](../ROADMAP.md). Visual rules are in [DESIGN.md](DESIGN.md).

## Canonical UI Map

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
| --- | --- | --- | --- | --- |
| History time | `AppShell`, `useHistoryReplay`, `Button` | [API](docs/api-contract.md): one snapshot for all screens. | Manual step, play, pause. | In Chrome, open vehicle 7001 and go from 07:35 to 07:40. |
| Map and card | `MapView`, `VehicleRow`, `IncidentScreen` | [T07](../ROADMAP.md), [API](docs/api-contract.md#alerts-t09) | Opened from the map or the list, the card follows the recording; opened from an alert, it shows the snapshot of the event. | In Chrome, check the marker, target stop and horizon. |
| Scrollbar | `base.css` | [DESIGN.md](DESIGN.md) | System scrolling, shared colors for panels. | Check the list on the map and the "Vehicles" table. |
| Select/Listbox | Native `select` on "Scenarios" | This contract: the menu and keyboard behavior belong to the browser. | Vehicle choice. | Open and close the list from the keyboard. |
| Toast | `Toast`, `AppShell` | [Alerts](docs/api-contract.md#alerts-t09) | Notification about an event in the current snapshot. Closing it hides the notification until the recording restarts. The log keeps the event. | Go from 07:35 to 07:40, open the card from the notification, check the log. |

The first snapshot loads on entry. The time is kept when you switch screens. The next snapshot and status are applied together. On a load error the player stops, and a banner shows the time of the last accepted snapshot and offers to retry. Until a successful response, the last received positions and deviations stay visible and the forecast risk is hidden. If the model fails, telemetry, measured deviations and time controls stay available. An empty snapshot is shown as a separate state. `null` values mean the snapshot has no value. Zero is shown as a number. [Check scenarios](../scripts/README.md#degradation-check-t10).
