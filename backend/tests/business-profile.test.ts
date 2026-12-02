import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPLICATION_IDENTITY,
  configuredBusinessName,
  emptyBusinessProfile,
  resolveBusinessPresentation,
  resolveBusinessProfile,
} from '../src/modules/settings/business-profile.js';

test('configured business profile values are retained without application defaults replacing them', () => {
  const configured = {
    name: 'Synthetic Bookshop Ltd',
    tagline: 'Books and stationery',
    address: 'Example Road',
    phone: '0110000000',
    email: 'owner@example.test',
  };
  assert.deepEqual(resolveBusinessProfile(configured), configured);
  assert.deepEqual(resolveBusinessPresentation(configured), configured);
});

test('missing and partial profiles stay explicit while presentation uses only a generic application label', () => {
  assert.deepEqual(resolveBusinessProfile(undefined), emptyBusinessProfile());
  assert.deepEqual(resolveBusinessProfile({ name: 'Independent Shop' }), {
    name: 'Independent Shop', tagline: '', address: '', phone: '', email: '',
  });
  assert.deepEqual(resolveBusinessPresentation({}), {
    ...emptyBusinessProfile(), name: APPLICATION_IDENTITY,
  });
});

test('invalid profile shapes do not become business settings or persist defaults', () => {
  for (const value of [null, [], 'Synthetic Bookshop']) {
    assert.deepEqual(resolveBusinessProfile(value), emptyBusinessProfile());
  }
});

test('snapshot-producing workflows can require a configured business name without fabricating one', () => {
  assert.equal(configuredBusinessName({ name: '  Independent Shop  ' }), 'Independent Shop');
  assert.equal(configuredBusinessName({ name: '' }), null);
  assert.equal(configuredBusinessName(undefined), null);
});
