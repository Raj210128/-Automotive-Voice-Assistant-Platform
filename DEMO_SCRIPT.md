# Demo Video Script — AutoConsult UK Voice Car Sales Assistant

**Target Duration:** ~3 minutes  
**Setup:** Browser open at the deployed URL (desktop split view: vehicle showroom on the left, Alex live transcript & status indicator on the right). Headphones recommended for crisp barge-in demo; text fallback visible at bottom right.

---

### Scene 1: Continuous Hands-Free Discovery (0:00 – 0:45)
- **Action:** Click **Talk to Alex** once to grant mic permission. Notice the status indicator switches to **Listening** (no wake word, no push-to-talk).
- **User (spoken):** *"Hi Alex, I'm looking for a family car. Ideally an automatic SUV under twenty-two thousand pounds."*
- **Expected UI & Voice:**
  - Status pulses **Thinking**, then **Speaking** while live transcript streams.
  - `search_vehicles` runs and updates the grid to automatic SUVs under £22,000, showing active filter chips (`bodyType: SUV`, `transmission: Automatic`, `maxPrice: 22000`).
  - Alex recommends 2–3 specific cars with concise trade-offs (e.g., Nissan Qashqai boot space vs Hyundai Kona lower mileage) and asks one follow-up question (e.g., fuel preference or annual mileage).

### Scene 2: Shared Mouse + Voice Context & Ambiguous Reference (0:45 – 1:25)
- **Action:** Use the **mouse** to click **Details** on the first car in the grid. Explain to viewer that both mouse and voice share one UI state.
- **User (spoken):** *"Actually, compare the second one from the search results with this car."*
- **Expected UI & Voice:**
  - `compare_vehicles` resolves `"this car"` (`selectedVehicleId`) and `"the second one"` (`displayedIds[1]`) and opens the **Side-by-Side Comparison** table.
  - Alex highlights the key trade-off (price, monthly finance, boot space, insurance group).

### Scene 3: Mid-Sentence Barge-In & Heard-History Truncation (1:25 – 2:00)
- **User (spoken):** *"Tell me more about the first one's features and running costs."*
- **Action:** Wait ~1.5 seconds while Alex is mid-sentence speaking, then **interrupt naturally**:
- **User (spoken mid-sentence):** *"Wait — just show me the interior photos instead."*
- **Expected UI & Voice:**
  - Audio playback stops immediately (< 150 ms).
  - Status returns to **Listening** -> **Thinking**.
  - Notice the interrupted assistant bubble in the transcript shows only the prefix actually heard, marked with an **Interrupted** badge!
  - `open_gallery` opens the **Interior** tab with the Wikimedia Commons representative photo attribution.

### Scene 4: Zero Results, Misheard Make & Shortlist (2:00 – 2:35)
- **User (spoken):** *"Go back, and check if you have any electric SUVs under eight thousand pounds."*
- **Expected UI & Voice:**
  - `go_back` returns cleanly, `search_vehicles` finds 0 exact matches, and Alex honestly states nothing matches £8,000 while presenting the closest EV/hybrid alternatives on screen.
- **User (spoken):** *"Okay, shortlist the Nissan Qashqai instead."* *(Demonstrates phonetic tolerance & shortlist sync.)*
- **Expected UI:** `shortlist_vehicle` adds the Qashqai and increments the **Shortlist (1)** badge in the navbar.

### Scene 5: Text Fallback & Latency Readout (2:35 – 3:00)
- **Action:** Click **Stop Voice**, type `"Show me my shortlist"` in the bottom-right text fallback box and press Enter.
- **Expected UI:** `uiState` switches to the Shortlist view, and point out the live **End-of-Speech to First Audio latency pill** in the header plus the **Image Attributions** modal.
