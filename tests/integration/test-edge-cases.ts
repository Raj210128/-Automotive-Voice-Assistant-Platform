import 'dotenv/config';
import assert from 'node:assert/strict';
import { InventoryStore } from '../../server/inventory.js';
import { SalesAgent } from '../../server/agent.js';
import { createInitialUIState, executeToolCall } from '../../server/tools.js';

async function main() {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) {
    console.error('Missing MISTRAL_API_KEY in .env');
    process.exit(1);
  }

  const store = new InventoryStore();
  await store.load();
  const agent = new SalesAgent(apiKey, store);
  let uiState = createInitialUIState(store);

  // 1. Misheard make ("Kashkai")
  console.log('1. Testing misheard make ("Nissan Kashkai")...');
  const r1 = await agent.runTurn('Do you have any Nissan Kashkai under £25,000?', uiState, 'voice');
  uiState = r1.uiState;
  console.log('  Reply:', r1.assistantText);
  assert.ok(uiState.displayedIds.some((id) => store.getById(id)?.model === 'Qashqai'));

  // 2. Zero results ("Electric car under £4,500")
  console.log('\n2. Testing zero results + closest alternative...');
  const r2 = await agent.runTurn('Actually, find me an electric SUV under £4,500.', uiState, 'voice');
  uiState = r2.uiState;
  console.log('  Reply:', r2.assistantText);
  assert.ok(uiState.displayedIds.length > 0);

  // 3. Contradictory requirements ("Diesel Tesla")
  console.log('\n3. Testing contradictory/impossible spec ("Diesel Tesla")...');
  const r3 = await agent.runTurn('What about a diesel Tesla Model 3?', uiState, 'voice');
  uiState = r3.uiState;
  console.log('  Reply:', r3.assistantText);

  // 4. Mid-turn AbortController cancellation (barge-in mid-tool-call / mid-stream)
  console.log('\n4. Testing AbortController mid-stream interruption...');
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 120);
  const r4 = await agent.runTurn('Tell me everything about the top 3 SUVs you have.', uiState, 'voice', {}, ac.signal);
  console.log('  Aborted flag:', r4.aborted);
  assert.equal(r4.aborted, true);

  // 5. Shared UI state sync ("compare the second one with this" after mouse selection)
  console.log('\n5. Testing mouse + voice shared state ("compare the second one with this")...');
  const searchOut = executeToolCall('search_vehicles', { bodyType: 'SUV', limit: 6 }, uiState, store, 'mouse');
  uiState = searchOut.uiState;
  const firstId = uiState.displayedIds[0];
  const secondId = uiState.displayedIds[1];
  const detailOut = executeToolCall('show_vehicle', { vehicleId: firstId }, uiState, store, 'mouse');
  uiState = detailOut.uiState;
  const r5 = await agent.runTurn('Compare the second one from the search list with this car.', uiState, 'voice');
  uiState = r5.uiState;
  console.log('  Expected:', [firstId, secondId], 'Tools:', r5.toolNamesCalled, 'CompareIds:', uiState.compareIds);
  assert.equal(uiState.view, 'compare');
  assert.ok(uiState.compareIds.includes(firstId) && uiState.compareIds.includes(secondId));

  console.log('\nAll edge-case integration checks passed!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
