import test from 'node:test';
import assert from 'node:assert/strict';
import { extractReadablePage, isAllowedResearchUrl, readResearchPage } from '../src/research.js';

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
const articleText = 'This is the main article content with enough meaningful words to be useful for research. '.repeat(8);

test('extracts article text and removes scripts, navigation and page chrome', () => {
  const page = extractReadablePage(`
    <html><head><title>Research Article</title><meta name="description" content="A useful description"></head>
    <body><nav>Navigation menu</nav><article><h1>Important finding</h1><p>${articleText}</p>
    <script>ignore this injected script</script></article><footer>Footer links</footer></body></html>`);
  assert.equal(page.title, 'Research Article');
  assert.equal(page.description, 'A useful description');
  assert.match(page.text, /Important finding/);
  assert.match(page.text, /main article content/);
  assert.doesNotMatch(page.text, /Navigation menu|Footer links|injected script/);
});

test('rejects non-web schemes, credentials and local/private URL targets', () => {
  for (const url of [
    'file:///etc/passwd', 'ftp://example.com/file', 'http://localhost/admin',
    'http://127.0.0.1/private', 'http://10.0.0.8/', 'http://192.168.1.2/',
    'http://169.254.169.254/latest/meta-data/', 'https://user:pass@example.com/'
  ]) assert.equal(isAllowedResearchUrl(url), false, url);
  assert.equal(isAllowedResearchUrl('https://example.com/article'), true);
});

test('reads a full article from an allowed public host', async () => {
  const response = new Response(`<html><title>Article title</title><article><p>${articleText}</p></article></html>`, {
    status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }
  });
  const page = await readResearchPage('https://example.test/story', {
    lookupImpl: publicLookup,
    fetchImpl: async (_url, options) => {
      assert.equal(options.redirect, 'manual');
      return response;
    }
  });
  assert.equal(page.title, 'Article title');
  assert.match(page.text, /main article content/);
  assert.equal(page.fetchedUrl, 'https://example.test/story');
});

test('rejects redirects to private or local destinations before following them', async () => {
  let fetchCount = 0;
  await assert.rejects(readResearchPage('https://example.test/start', {
    lookupImpl: publicLookup,
    fetchImpl: async () => {
      fetchCount += 1;
      return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } });
    }
  }), /redirect target is not permitted/);
  assert.equal(fetchCount, 1);
});

test('rejects hosts resolving to private network addresses', async () => {
  let fetched = false;
  await assert.rejects(readResearchPage('https://example.test/private', {
    lookupImpl: async () => [{ address: '10.0.0.4', family: 4 }],
    fetchImpl: async () => { fetched = true; return new Response(''); }
  }), /non-public address/);
  assert.equal(fetched, false);
});

test('rejects binary pages and responses over the download limit', async () => {
  await assert.rejects(readResearchPage('https://example.test/file', {
    lookupImpl: publicLookup,
    fetchImpl: async () => new Response('binary', { headers: { 'content-type': 'application/pdf' } })
  }), /not an HTML or plain-text/);

  await assert.rejects(readResearchPage('https://example.test/large', {
    lookupImpl: publicLookup,
    fetchImpl: async () => new Response('small body', {
      headers: { 'content-type': 'text/html', 'content-length': String(1024 * 1024 + 1) }
    })
  }), /exceeds the download size limit/);
});

test('rejects pages without enough readable text', async () => {
  await assert.rejects(readResearchPage('https://example.test/empty', {
    lookupImpl: publicLookup,
    fetchImpl: async () => new Response('<html><body><nav>Menu only</nav></body></html>', {
      headers: { 'content-type': 'text/html' }
    })
  }), /too little readable text/);
});
