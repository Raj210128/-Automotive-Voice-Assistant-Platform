import test from 'node:test';
import assert from 'node:assert/strict';
import { InventoryStore } from '../../server/inventory.js';
import { createInitialUIState, executeToolCall } from '../../server/tools.js';
import { SalesAgent } from '../../server/agent.js';
import { TokenBucketRateLimiter } from '../../server/rateLimiter.js';
import { VehicleSchema, type Vehicle } from '../../shared/schemas.js';

const MOCK_IMG = {
  url: 'https://upload.wikimedia.org/wikipedia/commons/example.jpg',
  thumbUrl: 'https://upload.wikimedia.org/wikipedia/commons/example_thumb.jpg',
  title: 'Representative Photo',
  author: 'Wikimedia Contributor',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
  representative: true,
};

const SAMPLE_VEHICLES: Vehicle[] = [
  {
    id: 'car-001',
    make: 'Nissan',
    model: 'Qashqai',
    trim: 'N-Connecta',
    year: 2022,
    price: 19495,
    monthlyFinance: 315,
    mileage: 22400,
    fuel: 'Hybrid',
    transmission: 'Automatic',
    bodyType: 'SUV',
    seats: 5,
    bootSpaceLitres: 504,
    mpgOrEvRange: { value: 53.3, unit: 'MPG', label: '53.3 MPG' },
    powerBhp: 190,
    insuranceGroup: 18,
    colour: 'Ceramic Grey',
    features: ['Apple CarPlay', '360 Camera', 'Adaptive Cruise Control'],
    owners: 1,
    images: { exterior: MOCK_IMG, interior: MOCK_IMG },
  },
  {
    id: 'car-002',
    make: 'Volkswagen',
    model: 'Golf',
    trim: 'Life',
    year: 2021,
    price: 16495,
    monthlyFinance: 269,
    mileage: 28100,
    fuel: 'Petrol',
    transmission: 'Manual',
    bodyType: 'Hatchback',
    seats: 5,
    bootSpaceLitres: 381,
    mpgOrEvRange: { value: 51.4, unit: 'MPG', label: '51.4 MPG' },
    powerBhp: 130,
    insuranceGroup: 15,
    colour: 'Moonstone Grey',
    features: ['Digital Cockpit', 'Apple CarPlay', 'Lane Assist'],
    owners: 1,
    images: { exterior: MOCK_IMG, interior: MOCK_IMG },
  },
  {
    id: 'car-003',
    make: 'Tesla',
    model: 'Model 3',
    trim: 'Long Range AWD',
    year: 2022,
    price: 24995,
    monthlyFinance: 399,
    mileage: 31000,
    fuel: 'Electric',
    transmission: 'Automatic',
    bodyType: 'Saloon',
    seats: 5,
    bootSpaceLitres: 561,
    mpgOrEvRange: { value: 360, unit: 'miles', label: '360 mi WLTP' },
    powerBhp: 440,
    insuranceGroup: 48,
    colour: 'Pearl White',
    features: ['Autopilot', 'Glass Roof', 'Heated Seats'],
    owners: 1,
    images: { exterior: MOCK_IMG, interior: MOCK_IMG },
  },
];

test('VehicleSchema rejects unrealistic combinations like Diesel Tesla', () => {
  const bad = {
    ...SAMPLE_VEHICLES[2],
    fuel: 'Diesel',
    mpgOrEvRange: { value: 55, unit: 'MPG', label: '55 MPG' },
  };
  assert.throws(() => VehicleSchema.parse(bad), /Tesla vehicles must be Electric/);
});

test('InventoryStore handles phonetic/misheard makes and models', () => {
  const store = new InventoryStore();
  store.loadFromMemory(SAMPLE_VEHICLES);

  const qashqai = store.search({ model: 'kashkai' });
  assert.equal(qashqai.matches.length, 1);
  assert.equal(qashqai.matches[0].id, 'car-001');

  const vw = store.search({ make: 'vw' });
  assert.equal(vw.matches.length, 1);
  assert.equal(vw.matches[0].id, 'car-002');
});

test('All 7 tools update shared UI state and support go_back + closest alternatives', () => {
  const store = new InventoryStore();
  store.loadFromMemory(SAMPLE_VEHICLES);
  let state = createInitialUIState(store);

  // 1. search_vehicles
  const s1 = executeToolCall('search_vehicles', { bodyType: 'SUV', maxPrice: 21000 }, state, store, 'voice');
  assert.equal(s1.ok, true);
  state = s1.uiState;
  assert.deepEqual(state.displayedIds, ['car-001']);
  assert.equal(state.view, 'grid');

  // 2. update_filters -> zero results triggers closest alternatives
  const s2 = executeToolCall('update_filters', { set: { maxPrice: 10000 } }, state, store, 'voice');
  assert.equal(s2.ok, true);
  assert.equal(s2.payload.noExactMatches, true);
  assert.ok(Array.isArray(s2.payload.closestAlternatives));
  state = s2.uiState;

  // 3. show_vehicle
  const s3 = executeToolCall('show_vehicle', { vehicleId: 'car-001' }, state, store, 'voice');
  assert.equal(s3.ok, true);
  state = s3.uiState;
  assert.equal(state.view, 'detail');
  assert.equal(state.selectedVehicleId, 'car-001');

  // 4. open_gallery (interior)
  const s4 = executeToolCall('open_gallery', { vehicleId: 'car-001', view: 'interior' }, state, store, 'voice');
  assert.equal(s4.ok, true);
  state = s4.uiState;
  assert.equal(state.view, 'gallery');
  assert.equal(state.galleryTab, 'interior');

  // 5. shortlist_vehicle
  const s5 = executeToolCall('shortlist_vehicle', { vehicleId: 'car-001', action: 'add' }, state, store, 'voice');
  assert.equal(s5.ok, true);
  state = s5.uiState;
  assert.deepEqual(state.shortlistIds, ['car-001']);

  // 6. compare_vehicles
  const s6 = executeToolCall('compare_vehicles', { vehicleIds: ['car-001', 'car-002'] }, state, store, 'voice');
  assert.equal(s6.ok, true);
  state = s6.uiState;
  assert.equal(state.view, 'compare');
  assert.deepEqual(state.compareIds, ['car-001', 'car-002']);

  // 7. go_back returns to gallery
  const s7 = executeToolCall('go_back', {}, state, store, 'voice');
  assert.equal(s7.ok, true);
  state = s7.uiState;
  assert.equal(state.view, 'gallery');

  // Invalid tool arguments rejected by Zod
  const badTool = executeToolCall('compare_vehicles', { vehicleIds: ['car-001'] }, state, store, 'voice');
  assert.equal(badTool.ok, false);
});

test('SalesAgent truncates assistant history to heard prefix on barge-in', () => {
  const store = new InventoryStore();
  store.loadFromMemory(SAMPLE_VEHICLES);
  const agent = new SalesAgent('test-key', store);
  const history = agent.getHistory();
  history.push(
    { role: 'user', content: 'Show me hybrid SUVs' },
    { role: 'assistant', content: 'The 2022 Nissan Qashqai N-Connecta is £19,495 and has a 504 litre boot.' }
  );

  agent.truncateLastAssistantTurn('The 2022 Nissan Qashqai N-Connecta is £19,495');
  assert.equal(
    history[1].content,
    'The 2022 Nissan Qashqai N-Connecta is £19,495 [interrupted by user]'
  );

  agent.truncateLastAssistantTurn('');
  assert.equal(history.length, 1);
});

test('TokenBucketRateLimiter enforces rate cap cleanly', () => {
  const limiter = new TokenBucketRateLimiter(2, 60_000);
  assert.equal(limiter.allow('ip1').allowed, true);
  assert.equal(limiter.allow('ip1').allowed, true);
  const third = limiter.allow('ip1');
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterMs > 0);
});
