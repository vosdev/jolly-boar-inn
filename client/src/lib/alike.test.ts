/** The listed questions the one being typed looks like, on lists the size of a small pack. */

import { describe, expect, it } from 'vitest'

import { alike, indexOf } from './alike'

const UNCLE =
  "Who said this? Seriously, you'll be a monkey's uncle before you'll ever hold a dragon scimitar."

const QUOTES = [
  'Who said this? What am I to do?',
  "Who said this? Welcome adventurer, to the world renowned Wizards' Tower, home to the Order of Wizards.",
  'Who said this? Look out, here comes TzTok-Jad!',
  'Who said this? Blub! Blub...where is my Juliet? Have you seen her?',
  UNCLE,
  "Who said this? Charles. Charles E. Trampin' at your service. Now, about that change you were going to give me...",
  'Who said this? Learn to read!',
  "Who said this? While me, I'm much more. I am the pyramidic containment of an A.",
  "Who said this? I've won the Dance Trophy at the Kandarin Ball three years in a trot!",
  'Who said this? You should be careful about insulting a witch. You never know what shape you could wake up in.',
  'Who said this? Me not stoopid, it worth at least 10,000 coins!',
]

const DROPS = [
  'Which boss drops the Tanzanite fang?',
  'Which boss drops Coconut?',
  'Which boss drops a Jar of sand?',
  'Which boss drops the Nihil horn?',
  'Which boss drops the Bottomless compost bucket?',
  'Which boss drops the Kraken tentacle?',
  'Which boss drops the Berserker ring?',
  'Which boss drops a Jar of miasma?',
  'Which of these drop the Dragon pickaxe?',
  'Which of these drop the Draconic visage?',
  "Which of these items is dropped by Vet'ion?",
  'Which of these is not dropped by the Alchemical Hydra?',
  'Where does the Abyssal whip come from?',
  'Where does the Leaf-bladed battleaxe come from?',
]

const SLAYER = [
  "Which item protects you from a banshee's scream?",
  'Which of these can only be harmed by leaf-bladed weapons, broad ammunition or Magic Dart?',
  'TzTok-Jad rears up, then slams his front legs into the ground. Which prayer do you need?',
  'Venom starts at 6 damage and grows with each hit. What is the most one hit of venom can deal?',
  'What spawns during the Corporeal Beast fight and leeches Hitpoints from players near it?',
  'Which monster does the witchwood icon protect you against?',
  'Which item must you use to finish off a rockslug?',
  'Which item must be lit and equipped in order to damage harpie bug swarms?',
  'Which of these boots protect you from the burning floor inside the Karuulm Slayer Dungeon?',
  'What Slayer level do you need to fight Araxxor?',
]

const BESTIARY = [
  'General Graardor wears Bandosian war armour, but what is he wearing on his feet?',
  'On which island does Elvarg, the dragon from Dragon Slayer I, live?',
  'Which demon, imprisoned beneath Prifddinas, is fought with a pickaxe instead of a weapon?',
  'Which boss waits at the end of the TzHaar Fight Cave?',
  'Which of these monsters are demons?',
  'What boss is based on a real-life praying mantis?',
  'Which piece of jewellery is seen in the area where the Mimic is fought?',
  'Which Dagannoth King attacks solely with Melee?',
  'How many waves are there in the Inferno, including TzKal-Zuk?',
]

const OTHERS = [
  ...QUOTES,
  'The lowest maintenance pet you will ever have.',
  'Life is short and then we die.',
  'Are those fleas all over it?',
  "You're never more than six feet away from one.",
  "Through sixty-three waves of TzHaar I came, and Jad's reward is a cloak of flame.",
  "Drawn from the dark, a beast's rare drop: two arrows fly where one would stop.",
  "Bones and a talisman, Zooknock's art: play the great ape and look the part.",
]

const find = (texts: readonly string[], ...typed: string[]): string[] =>
  alike(
    indexOf(texts, (text) => text),
    typed,
  )

describe('alike', () => {
  it.each(["You'll", 'youll', 'monkeys unc', 'youll never hold a dragn scimitar'])(
    'finds a quote from “%s”, typos and missing apostrophes aside',
    (typed) => {
      expect(find(QUOTES, typed)[0]).toBe(UNCLE)
    },
  )

  it('puts a rare word before the words every question has', () => {
    const found = find(DROPS, 'Which boss drops a jar of sand?')
    expect(found[0]).toBe('Which boss drops a Jar of sand?')
    expect(found.length).toBeLessThan(DROPS.length / 4)
  })

  it('finds a question from every third word left out', () => {
    for (const prompt of SLAYER) {
      const typed = prompt.split(' ').filter((_, index) => index % 3 !== 1)
      expect(find(SLAYER, typed.join(' '))[0]).toBe(prompt)
    }
  })

  it('finds nothing for another round’s questions', () => {
    const noisy = OTHERS.filter((other) => find(BESTIARY, other).length > 0)
    expect(noisy).toEqual([])
  })

  it('looks for each text on its own, so one that matches is not drowned by the rest', () => {
    const rows = ['Zulrah A snake in the swamp', 'Vorkath A dragon who sleeps']
    expect(find(rows, 'Zulrah', 'I have never been seen in daylight')).toEqual([rows[0]])
  })

  it('finds nothing for nothing, or for a single letter', () => {
    expect(find(QUOTES)).toEqual([])
    expect(find(QUOTES, '', '  ', '!?', 'y')).toEqual([])
  })
})
