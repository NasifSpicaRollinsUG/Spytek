import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGenerateCommand, isImageEditPrompt, isPlainGreetingPrompt, generateAndSendImage, requestCloudflareImage } from '../src/image-generation.js';

test('generate command is recognised without an exclamation mark', () => {
  assert.deepEqual(parseGenerateCommand('generate a futuristic city'), {
    matched: true,
    prompt: 'a futuristic city'
  });
  assert.deepEqual(parseGenerateCommand('GENERATE a red bicycle'), {
    matched: true,
    prompt: 'a red bicycle'
  });
});

test('generate command distinguishes a missing prompt from ordinary text', () => {
  assert.deepEqual(parseGenerateCommand('generate'), { matched: true, prompt: '' });
  assert.deepEqual(parseGenerateCommand('please generate a city'), {
    matched: true,
    prompt: 'a city'
  });
  assert.equal(parseGenerateCommand('!generate a city').matched, false);
});

test('ordinary greetings and conversation never trigger image generation or editing', () => {
  for (const message of [
    'hi',
    'hello',
    'hey Abbie',
    'how are you?',
    'what are you doing?',
    'good morning',
    'fuck you',
    'thanks 😂',
    'tell me something interesting'
  ]) {
    assert.equal(parseGenerateCommand(message).matched, false, message);
    assert.equal(isImageEditPrompt(message), false, message);
  }
});

test('final image dispatch boundary rejects greetings and social chat before cooldown or provider calls', async () => {
  const sent = [];
  const sock = { sendMessage: async (jid, payload) => sent.push({ jid, payload }) };
  for (const prompt of ['Hi', 'Hello', 'Hello Abbie', 'Hey Spi_tech', 'How are you?', 'What are you doing?', 'How are you?', 'Thanks', 'Fuck you', 'I miss you', 'Good morning']) {
    assert.equal(isPlainGreetingPrompt(prompt), true, prompt);
    assert.equal(await generateAndSendImage(sock, { remoteJid: 'test@s.whatsapp.net', sender: 'test', prompt }), false, prompt);
  }
  assert.equal(sent.length, 11);
  assert.ok(sent.every((entry) => entry.payload.text === 'I’m here 😊'));
});

test('image editing requires a clear edit instruction', () => {
  assert.equal(isImageEditPrompt('Change the background to a beach'), true);
  assert.equal(isImageEditPrompt('Please make this look like a cartoon'), true);
  assert.equal(isImageEditPrompt('Remove the person in the background'), true);
  assert.equal(isImageEditPrompt('My new profile photo'), false);
  assert.equal(isImageEditPrompt('What is in this picture?'), false);
});

test('Cloudflare image request refuses to run without configured credentials', async () => {
  await assert.rejects(
    requestCloudflareImage({
      prompt: 'a mountain at sunrise',
      credentials: { accountId: '', apiToken: '' },
      fetchImpl: async () => { throw new Error('must not call fetch'); }
    }),
    /not configured/
  );
});

test('Cloudflare image request sends a prompt and reads base64 image output', async () => {
  let captured;
  const bytes = Buffer.from('generated-image');
  const result = await requestCloudflareImage({
    prompt: 'a mountain at sunrise',
    credentials: { accountId: 'account-test', apiToken: 'token-test' },
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(JSON.stringify({
        success: true,
        result: { image: bytes.toString('base64') }
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
  });
  assert.equal(captured.url, 'https://api.cloudflare.com/client/v4/accounts/account-test/ai/run/@cf/black-forest-labs/flux-2-klein-4b');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers.authorization, 'Bearer token-test');
  assert.equal(captured.options.body.get('prompt'), 'a mountain at sunrise');
  assert.deepEqual(result, bytes);
});

test('non-image writing requests are not mistaken for image generation', () => {
  assert.equal(parseGenerateCommand('Can you generate a summary of this report').matched, false);
  assert.equal(parseGenerateCommand('Make me laugh').matched, false);
});

test('long research and writing requests never trigger image generation', () => {
  const prompts = [
    'Research deeply why WhatsApp introduced end-to-end encryption. Find multiple reliable sources, compare their explanations, analyze the historical reasons, verify the important facts, and give me a detailed answer. Don\'t rush; I want to see your entire research process before the final answer.',
    'Give me a detailed answer about the history of encryption.',
    'Make me a report comparing several sources.',
    'Generate a summary of this report.',
    'Create an analysis of the historical reasons.'
  ];
  for (const prompt of prompts) {
    assert.equal(parseGenerateCommand(prompt).matched, false, prompt);
  }
});

test('how-to and explanatory questions about drawing stay in normal conversation', () => {
  const prompts = [
    'How do I draw a circle?',
    'Can you explain how to create a logo?',
    'I am learning to paint landscapes.',
    'What is the best way to draw a realistic face?',
    'I want to learn how to illustrate a book cover.',
    'Generate a report about image recognition.',
    'Create a summary of this image.',
    'Can you draw a conclusion from these results?'
  ];
  for (const prompt of prompts) {
    assert.equal(parseGenerateCommand(prompt).matched, false, prompt);
  }
});

test('direct visual commands remain supported after stricter intent detection', () => {
  for (const prompt of [
    'Draw a circle',
    'Please draw a circle for me.',
    'Can you draw a small village?',
    'I want you to create an image of a quiet lake.',
    'Please generate a futuristic car.',
    'Show me a picture of a mountain.',
    'Could you make a logo for Spi_tech?'
  ]) {
    assert.equal(parseGenerateCommand(prompt).matched, true, prompt);
  }
});

test('ordinary conversational messages containing visual nouns do not trigger generation', () => {
  const prompts = [
    'I saw a picture yesterday and it reminded me of you.',
    'What is your favourite photo?',
    'The image you sent was interesting.',
    'Can you explain what is in this picture?',
    'I need help understanding this drawing.',
    'That logo looks familiar.',
    'Please tell me whether the photo is clear.',
    'Research the history of portrait photography.'
  ];
  for (const prompt of prompts) {
    assert.equal(parseGenerateCommand(prompt).matched, false, prompt);
  }
});

test('explicit image requests still trigger generation', () => {
  for (const prompt of [
    'Can you create an image of a quiet lake?',
    'I want a photo of a red sports car.',
    'Please make a logo for my project.',
    'Could you draw a small village at sunrise?'
  ]) {
    assert.equal(parseGenerateCommand(prompt).matched, true, prompt);
  }
});

test('visual generation remains available when an image intent is clear', () => {
  for (const prompt of [
    'Generate a boy going to school',
    'Create a logo for Spi_tech',
    'Draw a city at night',
    'Please make an image of a futuristic car'
  ]) {
    assert.equal(parseGenerateCommand(prompt).matched, true, prompt);
  }
});
