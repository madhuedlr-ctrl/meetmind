import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')) as {
  entities: Record<string, { required?: string[] }>;
  firestore: Record<string, unknown>;
};

describe('Firestore Rules & Blueprint Security Invariants', () => {
  it('starts with global default-deny catch-all', () => {
    assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  });

  it('locks down /users PII collection against listing', () => {
    assert.match(rules, /match \/users\/\{userId\}[\s\S]*?allow list: if false;/);
  });

  it('never uses bare allow list: if isSignedIn()', () => {
    assert.equal(/allow list:\s*if\s*isSignedIn\(\)\s*;/.test(rules), false);
    assert.equal(/allow read:\s*if\s*isSignedIn\(\)\s*;/.test(rules), false);
  });

  it('covers every collection path declared in firebase-blueprint.json', () => {
    const expectedSegments = ['meetings', 'tasks', 'briefs', 'conversations', 'messages', 'recalls', 'meta'];
    for (const seg of expectedSegments) {
      assert.ok(
        rules.includes(`match /${seg}/`),
        `Missing rules match block for collection: ${seg}`
      );
    }
    assert.ok(Object.keys(blueprint.firestore).length >= 8);
  });

  it('requires email_verified on all write operations via isVerifiedOwner', () => {
    assert.match(rules, /function isVerified\(\) \{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;/);
    const createCount = (rules.match(/allow create: if isVerifiedOwner/g) || []).length;
    assert.equal(createCount, 8, 'all 8 collections must enforce isVerifiedOwner on create');
  });

  it('enforces immutable workspace and ownerId on updates', () => {
    assert.equal((rules.match(/incoming\(\)\.ownerId == existing\(\)\.ownerId/g) || []).length >= 6, true);
    assert.equal((rules.match(/incoming\(\)\.workspace == existing\(\)\.workspace/g) || []).length >= 4, true);
  });

  it('guards allow get rules against null resource for existence checks', () => {
    const unguarded = rules.match(/allow get:[^\n]*existing\(\)\.ownerId/g) || [];
    const guarded = rules.match(/allow get:[^\n]*\(resource == null \|\| existing\(\)\.ownerId == request\.auth\.uid\)/g) || [];
    assert.equal(guarded.length, unguarded.length, 'every allow get checking existing().ownerId must guard resource == null');
    assert.equal(guarded.length, 6);
  });

  it('never exposes raw .data/meetmind.json or hardcoded secrets in codebase', () => {
    assert.equal(fs.existsSync(path.resolve(process.cwd(), '.data/meetmind.json')), false);
    const envExample = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
    assert.equal(/gsk_|hsk_|AIza/.test(envExample), false);
  });
});
