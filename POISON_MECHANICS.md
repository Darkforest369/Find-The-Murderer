# Poison Mechanics

Poison is applied during the night by the Poisoner. Poisoned status lasts for the
current night and is resolved as follows:

- At the start of the next Night Phase, all poisoned statuses and prior Guardian
  protection targets are cleared before the Poisoner acts. Doctor checks do not
  remove poison.
- **Murderer:** Cannot kill anyone. They are informed they are poisoned, and
  their UI is disabled.
- **Doctor:** Receives inverted information. If they check a healthy player,
  they are told the player is **POSITIVE**. If they check the Poisoner, they
  are told **NEGATIVE**. If they check a poisoned player, they are told
  **NEGATIVE**.
- **Neighbour:** Receives a wrong count of evil neighbours (for example, if the
  real count is 1, they are told 0 or 2).
- **Guardian:** If poisoned, their protection fails. The player they selected
  is **NOT** protected from the Murderer. They are not informed of this failure.
- **Undertaker:** Receives the wrong role when inspecting a dead body.
- **Nurse:** The Nurse's information is locked at the start. Poison on the Nurse
  does nothing.
- **Villager:** No effect; Villagers have no night actions.
- **Poisoner:** Cannot poison themselves. The UI excludes them and the server
  rejects a self-poison action.
