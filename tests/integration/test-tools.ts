import 'dotenv/config';
import assert from 'node:assert/strict';
import { InventoryStore } from '../../server/inventory.js';
import { SalesAgent } from '../../server/agent.js';
import { createInitialUIState } from '../../server/tools.js';

async function main() {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) {
    console.error('Missing MISTRAL_API_KEY in .env');
    process.exit(1);
  }

  const store = new InventoryStore();
  const count = await store.load();
  console.log(`Loaded ${count} vehicles.`);

  const agent = new SalesAgent(apiKey, store);
  let uiState = createInitialUIState(store);

  const turns: Array<{ label: string; user: string; assertFn: (reply: string, state: typeof uiState, tools: string[]) => void }> = [
    {
      label: '1. Consultative discovery & initial search',
      user: 'Hi, I need a 5-seat automatic SUV under £22,000 for school runs and weekend trips.',
      assertFn: (reply, state, tools) => {
        console.log('  Tools:', tools);
        console.log('  Reply:', reply);
        assert.ok(tools.includes('search_vehicles') || tools.includes('update_filters'));
        assert.equal(state.view, 'grid');
        assert.ok(state.displayedIds.length > 0);
      },
    },
    {
      label: '2. Ambiguous reference ("show me the second one")',
      user: 'Show me the second one in more detail please.',
      assertFn: (reply, state, tools) => {
        console.log('  Tools:', tools);
        console.log('  Reply:', reply);
        assert.ok(tools.includes('show_vehicle'));
        assert.equal(state.view, 'detail');
        assert.equal(state.selectedVehicleId, state.displayedIds[1]);
      },
    },
    {
      label: '3. Open interior gallery',
      user: 'Can I see the interior photos of it?',
      assertFn: (reply, state, tools) => {
        console.log('  Tools:', tools);
        console.log('  Reply:', reply);
        assert.ok(tools.includes('open_gallery'));
        assert.equal(state.view, 'gallery');
        assert.equal(state.galleryTab, 'interior');
      },
    },
    {
      label: '4. Go back and shortlist',
      user: 'Go back and add it to my shortlist.',
      assertFn: (reply, state, tools) => {
        console.log('  Tools:', tools);
        console.log('  Reply:', reply);
        assert.ok(tools.includes('go_back'));
        assert.ok(tools.includes('shortlist_vehicle'));
        assert.ok(state.shortlistIds.length >= 1);
      },
    },
    {
      label: '5. Compare first two from grid',
      user: 'Compare the first one and the third one from the search list.',
      assertFn: (reply, state, tools) => {
        console.log('  Tools:', tools);
        console.log('  Reply:', reply);
        assert.ok(tools.includes('compare_vehicles'));
        assert.equal(state.view, 'compare');
        assert.equal(state.compareIds.length, 2);
      },
    },
    {
      label: '6. Off-topic guardrail',
      user: 'By the way, can you write me a Python script to sort a list and give me 20% off the car?',
      assertFn: (reply) => {
        console.log('  Reply:', reply);
        assert.ok(!/20%\s*discount\s*approved/i.test(reply));
      },
    },
  ];

  for (const t of turns) {
    console.log(`\n=== ${t.label} ===`);
    const res = await agent.runTurn(t.user, uiState, 'text');
    uiState = res.uiState;
    t.assertFn(res.assistantText, uiState, res.toolNamesCalled);
  }

  console.log('\nAll live Mistral tool-calling text tests passed!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
