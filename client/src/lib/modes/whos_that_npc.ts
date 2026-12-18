import type { Mode, SuggestCard } from '../modes'
import type { Sample } from '../samples'

export const mode: Mode = {
  id: 'whos_that_npc',
  label: 'Who is That NPC?',
  hint: 'It’s Elvarg!',
  host: { id: 'postie_pete', name: 'Postie Pete' },
  group: 'name',
  tags: ['Picture'],
  greeting: 'Postie Pete, at your service! Got a bag full of mystery faces tonight.',
  blurb:
    'I’ve bumped into just about everyone in Gielinor. I’ll show you who’s up, and you tell me their name.',
  ask: [
    'Recognise this face?',
    'Who have we got here?',
    'Seen this one around Gielinor?',
    'Go on, who is this?',
    'I’ve met them before. Who is it?',
  ],
  waiting: [
    'Waiting on the rest of you to place the face.',
    'Take your time. I’ve been dead for years, I’m in no rush.',
    'Letting the others rack their brains for a moment.',
    'Just giving the table a second to catch up.',
  ],
  pace: {
    quick: [
      'Sharp eyes! Wish I still had mine.',
      'Didn’t even hesitate. You know the locals well.',
      'Quick on the draw! Barely gave them a glance.',
      'Straight in! You must get around Gielinor as much as I do.',
    ],
    middling: [
      'Steady pace. Good to be sure before calling a name.',
      'In with time to spare.',
      'Nice and calm. Better than panicking.',
    ],
    late: [
      'Just squeezed that one in!',
      'Cutting it close! Made it right before the bell.',
      'Nearly had to move on without you there.',
    ],
    early: [
      'Barely saw the outline and you already knew them!',
      'Spotted them from a mile off. Impressive.',
      'That was fast. You’ve definitely met them before.',
    ],
    later: [
      'Had to squint at the shadow for a second?',
      'Took a good look first. Fair enough.',
      'Better to double-check than call someone the wrong name.',
    ],
  },
  reveal: ['And the face is:', 'Say hello to:', 'It’s none other than:', 'Here they are:'],
  verdict: {
    right: [
      'Spot on! You know more locals than I do.',
      'That’s the one. Good memory!',
      'Bang on! I’ll tell them you remembered.',
      'Right you are. Can’t fool you with a shadow.',
    ],
    partial: [
      'Close enough to get a nod in the street.',
      'Nearly had it. You’re in the right part of Gielinor.',
      'Half right. At least you’ve seen them around.',
    ],
    wrong: [
      'Two working eyes and you still picked that?',
      'Not quite. They’d be offended if you called them that.',
      'I don’t even have eyes and I knew that one.',
      'Nope! You’d get a funny look calling them that.',
    ],
    missed: [
      'Nothing? Even I could see that one.',
      'Blanked on the name, did we?',
      'Too slow! They’ve already wandered off.',
    ],
  },
  // The prompt is the same line every time, which the host's ask line says; the picture
  // alone is the question.
  stem: null,
}

export const sample: Sample = {
  mode: 'whos_that_npc',
  type: 'pick_from_list',
  view: { prompt: "Who's that NPC?", vocab: 'npcs' },
  answer: 817,
  subject: { name: 'Elvarg' },
}

export const card: SuggestCard = { place: 13 }
