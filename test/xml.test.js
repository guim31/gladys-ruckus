// -----------------------------------------------------------------------------
// The small XML reader: the shapes the controller sends, entities, and the
// malformed answers it must refuse rather than misread.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeAttr, findAll, findFirst, parseXml } from '../src/ruckus/xml.js';

test('reads the declaration, the doctype, nested and self-closing elements', () => {
  const root = parseXml(
    '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE ajax-response>\n' +
      '<ajax-response><response type="object" id="DEH"><apstamgr-stat>' +
      `<ap mac="24:79:2a:00:00:01" devname='Salon "TV"'><radio channel="11"/></ap>` +
      '<!-- a comment --><ap mac="24:79:2a:00:00:02" devname="A &amp; B &#233;&#x41;" />' +
      '</apstamgr-stat></response></ajax-response>',
  );
  assert.equal(root.name, 'ajax-response');
  const aps = findAll(root, 'ap');
  assert.deepEqual(
    aps.map((ap) => ap.attrs.devname),
    ['Salon "TV"', 'A & B éA'],
  );
  assert.equal(findFirst(root, 'radio').attrs.channel, '11');
  assert.equal(findFirst(root, 'nothing'), null);
});

test('a ">" inside an attribute value does not end the tag', () => {
  const root = parseXml('<a x="1 > 0" y=\'b\'><b/></a>');
  assert.equal(root.attrs.x, '1 > 0');
  assert.equal(root.children[0].name, 'b');
});

test('refuses malformed answers', () => {
  for (const bad of ['', 'not xml', '<a><b></a>', '<a>', '<a/><b/>', '<a x="1></a>', '<a></b>']) {
    assert.throws(() => parseXml(bad), { name: 'XmlError' }, JSON.stringify(bad));
  }
  assert.throws(() => parseXml(undefined), { name: 'XmlError' });
});

test('an entity declared in a DTD is never expanded', () => {
  const root = parseXml(
    '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a v="&x;"/>',
  );
  // The declarations are skipped, the unknown entity is left as written.
  assert.equal(root.name, 'a');
  assert.equal(root.attrs.v, '&x;');
});

test('escapes attribute values written into a request', () => {
  assert.equal(escapeAttr(`a'b"<&>`), 'a&apos;b&quot;&lt;&amp;&gt;');
});
