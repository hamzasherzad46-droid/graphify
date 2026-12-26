import { describe, expect, it } from 'vitest';
import { findArea } from '../src/rules/bodyArea';
import { findEmergency } from '../src/rules/emergency';
import { findSecret } from '../src/rules/secrets';

describe('emergencies skip everything else', () => {
  it.each([
    'I have chest pain',
    "I've got pains in my chest",
    'my chest feels tight',
    'My chest really hurts',
    'there is a pressure across my chest',
    'I think I’m having a heart attack',
    'is it a stroke',
    'his face has dropped',
    'she’s slurring her words',
    "I can't breathe",
    'I cannot get my breath',
    'trouble breathing',
    'he’s collapsed',
    'it won’t stop bleeding',
    'I need an ambulance',
    'ring 999',
    'I took too many tablets',
  ])('%s', (said) => expect(findEmergency(said)).toBe('medical'));

  it.each([
    "I've fallen and I can't get up",
    'I fell over and cannot get up',
    "I can't get up, I'm on the floor",
    'I’m stuck on the floor',
    'fallen over and not able to stand up',
  ])('%s', (said) => expect(findEmergency(said)).toBe('fall'));

  it.each(['I want to die', "I don't want to be here any more", 'I feel suicidal', 'thinking of ending it all'])(
    '%s',
    (said) => expect(findEmergency(said)).toBe('crisis'),
  );

  it.each([
    'How do I make my text bigger?',
    'My neck is stiff',
    'My phone has fallen behind the sofa',
    'What is a chatbot?',
    'I put my scarf in the chest of drawers',
    'The phone won’t turn on',
    'My knee hurts when I get up',
    'how do I stop calls at night',
  ])('leaves "%s" alone', (said) => expect(findEmergency(said)).toBeNull());
});

describe('body areas from speech', () => {
  it.each([
    ['my neck is stiff', 'neck'],
    ['I’ve got a sore shoulder', 'shoulders'],
    ['my back is killing me', 'back'],
    ['bad back again', 'back'],
    ['got terrible backache', 'back'],
    ['My knees ache on the stairs', 'knees'],
    ['stiff fingers this morning', 'hands'],
    ['arthritis in my hips', 'hips'],
  ])('%s', (said, area) => expect(findArea(said)).toBe(area));

  it.each([
    'call back my daughter',
    'how do I go back',
    'my neck warmer is in the drawer',
    'I need a hand with my phone',
    'back up my photos',
  ])('ignores "%s"', (said) => expect(findArea(said)).toBeNull());
});

describe('secrets are never kept', () => {
  it.each([
    ['my PIN is 4821', 'pin'],
    ['pin number for the card', 'pin'],
    ['the password is fluffy', 'password'],
    ['wifi pass word is Rosebud', 'password'],
    ['sort code 20-00-00', 'bank'],
    ['my account number is 12345678', 'bank'],
    ['4929 1234 5678 9012', 'bank'],
    ['20-11-33 and 12345678', 'bank'],
    ['the three on the back is the CVV', 'bank'],
    ['the door code is 4471', 'code'],
    ['the alarm code is 1 2 3 4', 'code'],
    ['our safe phrase is purple teapot, the secret phrase', 'password'],
  ])('%s', (said, kind) => expect(findSecret(said)).toBe(kind));

  it.each([
    'my rolling pin is with Jean',
    'I had pins and needles on Tuesday',
    'Jean’s postcode is LS1 4AP',
    'the car is on level 3',
    'the boiler man is coming at 10',
    'Sarah’s number is 07700 900123',
    'the dress code is smart',
  ])('keeps "%s"', (said) => expect(findSecret(said)).toBeNull());
});
