// Offline opening collection. No model or network access needed.
export const reserve = [
  {
    "brand": "Lunar conservatory",
    "title": "Night bloom",
    "intro": "The last flower on the moon opens for one sound.",
    "paper": "#221c34",
    "ink": "#fbf3ff",
    "accent": "#d1a2ff",
    "font": "italic",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "bloom",
      "finish": "opal",
      "symmetry": 8,
      "twist": 5,
      "seed": 25
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Sing to it",
        "next": "B",
        "effect": "idle",
        "alternate": "Strike a bell"
      },
      "B": {
        "message": "The petals hum your tune back in harmony.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "A silver moth climbs out of the ringing flower.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "stage",
      "align": "center",
      "size": "display",
      "type": "italic"
    },
    "motion": {
      "enter": "rise",
      "leave": "turn",
      "text": "fade",
      "easing": "soft"
    }
  },
  {
    "brand": "Polar observatory",
    "title": "A second sun",
    "intro": "A tiny star is circling the station. Where should it land?",
    "paper": "#17212c",
    "ink": "#fff8e9",
    "accent": "#ffcc65",
    "font": "mono",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "orbit",
      "finish": "alloy",
      "symmetry": 4,
      "twist": 8,
      "seed": 512
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Open the roof",
        "next": "B",
        "effect": "idle",
        "alternate": "Send it home"
      },
      "B": {
        "message": "Every dial in the station begins to glow.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "Your telescope catches a wave from its older sister.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "index",
      "align": "left",
      "size": "bold",
      "type": "mono"
    },
    "motion": {
      "enter": "zoom",
      "leave": "drift",
      "text": "lift",
      "easing": "soft"
    }
  },
  {
    "brand": "Echoes",
    "title": "Shadows & Sun",
    "intro": "Choose a borrowed identity for a town where shadows vote.",
    "paper": "#f0ede3",
    "ink": "#222223",
    "accent": "#234bad",
    "font": "serif",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "vortex",
      "finish": "pearl",
      "symmetry": 6,
      "twist": 2,
      "seed": 999
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Borrow Mara",
        "next": "B",
        "effect": "idle",
        "alternate": "Wake the mayor"
      },
      "B": {
        "message": "Every book in the library knows your name.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "Your shadow declares tomorrow a holiday.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "journal",
      "align": "left",
      "size": "bold",
      "type": "serif"
    },
    "motion": {
      "enter": "turn",
      "leave": "turn",
      "text": "fade",
      "easing": "soft"
    }
  },
  {
    "brand": "Volcanic winter",
    "title": "Crater choir",
    "intro": "At the edge of the crater, the steam has started to sing.",
    "paper": "#20141c",
    "ink": "#fff0dc",
    "accent": "#ff8963",
    "font": "black",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "prism",
      "finish": "opal",
      "symmetry": 7,
      "twist": 5,
      "seed": 1486
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Join the choir",
        "next": "B",
        "effect": "idle",
        "alternate": "Listen below"
      },
      "B": {
        "message": "The mountain answers in a deep, warm bass.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "You hear ice cracking in time with the melody.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "poster",
      "align": "left",
      "size": "display",
      "type": "black"
    },
    "motion": {
      "enter": "rise",
      "leave": "drift",
      "text": "lift",
      "easing": "soft"
    }
  },
  {
    "brand": "Ghost frequency",
    "title": "Last contact",
    "intro": "A retired satellite is calling your kitchen radio.",
    "paper": "#071e26",
    "ink": "#eef9ee",
    "accent": "#78ead3",
    "font": "sans",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "orbit",
      "finish": "alloy",
      "symmetry": 6,
      "twist": 7,
      "seed": 1973
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Answer the call",
        "next": "B",
        "effect": "idle",
        "alternate": "Trace the signal"
      },
      "B": {
        "message": "The voice asks if you still keep the postcards.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "The source is a tin box beneath your floorboards.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "spread",
      "align": "center",
      "size": "bold",
      "type": "sans"
    },
    "motion": {
      "enter": "zoom",
      "leave": "turn",
      "text": "fade",
      "easing": "soft"
    }
  },
  {
    "brand": "Insecta",
    "title": "Orchestra",
    "intro": "Conduct an orchestra of insects under a violet sky.",
    "paper": "#e8efdb",
    "ink": "#192c24",
    "accent": "#285e49",
    "font": "serif",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "bloom",
      "finish": "alloy",
      "symmetry": 5,
      "twist": 3,
      "seed": 2460
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Cue the cicadas",
        "next": "B",
        "effect": "idle",
        "alternate": "Cue the bees"
      },
      "B": {
        "message": "A thousand wings strike the opening chord.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "The swarm spells your name in the air.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "gallery",
      "align": "left",
      "size": "bold",
      "type": "serif"
    },
    "motion": {
      "enter": "turn",
      "leave": "drift",
      "text": "lift",
      "easing": "soft"
    }
  },
  {
    "brand": "Lost property",
    "title": "Reverse rain",
    "intro": "Change one law of nature before the city wakes.",
    "paper": "#071e26",
    "ink": "#eef9ee",
    "accent": "#78ead3",
    "font": "sans",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "weave",
      "finish": "opal",
      "symmetry": 5,
      "twist": 6,
      "seed": 2947
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Reverse the rain",
        "next": "B",
        "effect": "idle",
        "alternate": "Cancel gravity"
      },
      "B": {
        "message": "The streets dry as drops fly into the clouds.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "Your slippers drift past a startled flock of pigeons.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "spread",
      "align": "left",
      "size": "display",
      "type": "sans"
    },
    "motion": {
      "enter": "rise",
      "leave": "turn",
      "text": "fade",
      "easing": "soft"
    }
  },
  {
    "brand": "Desert exchange",
    "title": "Glass signal",
    "intro": "The phone in the dunes only rings during a sandstorm.",
    "paper": "#f0ede3",
    "ink": "#222223",
    "accent": "#234bad",
    "font": "serif",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "shell",
      "finish": "pearl",
      "symmetry": 8,
      "twist": 7,
      "seed": 3434
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Pick up",
        "next": "B",
        "effect": "idle",
        "alternate": "Let it ring"
      },
      "B": {
        "message": "A sailor asks you how far to the sea.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "The next dune lights up with a thousand calls.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "index",
      "align": "left",
      "size": "bold",
      "type": "serif"
    },
    "motion": {
      "enter": "zoom",
      "leave": "drift",
      "text": "lift",
      "easing": "soft"
    }
  },
  {
    "brand": "Memory garden",
    "title": "Forget me slowly",
    "intro": "Plant a memory before the first frost.",
    "paper": "#e8efdb",
    "ink": "#192c24",
    "accent": "#285e49",
    "font": "serif",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "bloom",
      "finish": "pearl",
      "symmetry": 9,
      "twist": 6,
      "seed": 3921
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Plant a song",
        "next": "B",
        "effect": "idle",
        "alternate": "Plant a face"
      },
      "B": {
        "message": "Your song comes back as a field of bells.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "Every flower turns towards someone behind you.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "stage",
      "align": "center",
      "size": "bold",
      "type": "serif"
    },
    "motion": {
      "enter": "turn",
      "leave": "turn",
      "text": "fade",
      "easing": "soft"
    }
  },
  {
    "brand": "Underwater cinema",
    "title": "Low tide",
    "intro": "Tonight’s film is projected onto the underside of the sea.",
    "paper": "#071e26",
    "ink": "#eef9ee",
    "accent": "#78ead3",
    "font": "sans",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "shell",
      "finish": "opal",
      "symmetry": 5,
      "twist": 9,
      "seed": 4408
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Dive deeper",
        "next": "B",
        "effect": "idle",
        "alternate": "Float up"
      },
      "B": {
        "message": "The credits unwind along the ocean floor.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "The moon makes a cameo in the final scene.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "gallery",
      "align": "left",
      "size": "display",
      "type": "sans"
    },
    "motion": {
      "enter": "rise",
      "leave": "drift",
      "text": "lift",
      "easing": "soft"
    }
  },
  {
    "brand": "Nebula transit",
    "title": "The night express",
    "intro": "Your ticket has two destinations printed over each other.",
    "paper": "#17212c",
    "ink": "#fff8e9",
    "accent": "#ffcc65",
    "font": "mono",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "weave",
      "finish": "alloy",
      "symmetry": 4,
      "twist": 2,
      "seed": 4895
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Visit yesterday",
        "next": "B",
        "effect": "idle",
        "alternate": "Visit tomorrow"
      },
      "B": {
        "message": "You wave at yourself through the carriage window.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "A stranger hands you a letter in your handwriting.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "poster",
      "align": "left",
      "size": "bold",
      "type": "mono"
    },
    "motion": {
      "enter": "zoom",
      "leave": "turn",
      "text": "fade",
      "easing": "soft"
    }
  },
  {
    "brand": "Bureau of weather",
    "title": "Pocket storm",
    "intro": "A storm fits inside your coat pocket. Where will you release it?",
    "paper": "#221c34",
    "ink": "#fbf3ff",
    "accent": "#d1a2ff",
    "font": "italic",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "vortex",
      "finish": "opal",
      "symmetry": 7,
      "twist": 9,
      "seed": 5382
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Water the city",
        "next": "B",
        "effect": "idle",
        "alternate": "Flood the moon"
      },
      "B": {
        "message": "Every rooftop becomes a tiny green island.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "The craters fill with luminous blue water.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "journal",
      "align": "left",
      "size": "bold",
      "type": "italic"
    },
    "motion": {
      "enter": "turn",
      "leave": "drift",
      "text": "lift",
      "easing": "soft"
    }
  },
  {
    "brand": "midnight bakery",
    "title": "Infinite loaf",
    "intro": "The bread keeps rising through the ceiling.",
    "paper": "#20141c",
    "ink": "#fff0dc",
    "accent": "#ff8963",
    "font": "black",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "weave",
      "finish": "pearl",
      "symmetry": 3,
      "twist": 7,
      "seed": 5869
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Cut a slice",
        "next": "B",
        "effect": "idle",
        "alternate": "Feed the starter"
      },
      "B": {
        "message": "Your slice contains an entire wheat field.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "The bakery gently lifts off the ground.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "spread",
      "align": "center",
      "size": "display",
      "type": "black"
    },
    "motion": {
      "enter": "rise",
      "leave": "turn",
      "text": "fade",
      "easing": "soft"
    }
  },
  {
    "brand": "Winter workshop",
    "title": "Frozen time",
    "intro": "The clockmaker has hidden an hour inside a glacier.",
    "paper": "#f0ede3",
    "ink": "#222223",
    "accent": "#234bad",
    "font": "serif",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "prism",
      "finish": "alloy",
      "symmetry": 9,
      "twist": 5,
      "seed": 6356
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Wind the clock",
        "next": "B",
        "effect": "idle",
        "alternate": "Melt the ice"
      },
      "B": {
        "message": "The northern lights run backwards for one hour.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "A summer afternoon spills into your hands.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "index",
      "align": "left",
      "size": "bold",
      "type": "serif"
    },
    "motion": {
      "enter": "zoom",
      "leave": "drift",
      "text": "lift",
      "easing": "soft"
    }
  },
  {
    "brand": "Tidal archive",
    "title": "Whale song",
    "intro": "Choose a sound to keep in the shell library.",
    "paper": "#221c34",
    "ink": "#fbf3ff",
    "accent": "#d1a2ff",
    "font": "italic",
    "tree": {
      "boxes": "RS",
      "brand": "11",
      "title": "12",
      "intro": "13",
      "art": "2",
      "story": "14",
      "button": "15",
      "widgets": []
    },
    "sculpture": {
      "motif": "shell",
      "finish": "opal",
      "symmetry": 7,
      "twist": 5,
      "seed": 6843
    },
    "surfaces": [],
    "states": {
      "A": {
        "message": "Choose a path",
        "action": "Catch the surf",
        "next": "B",
        "effect": "idle",
        "alternate": "Save a whisper"
      },
      "B": {
        "message": "The waves follow you all the way home.",
        "action": "Try the other path",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "You hear your name in every seashell.",
        "action": "Try the other path",
        "next": "B",
        "effect": "split"
      }
    },
    "layout": {
      "composition": "gallery",
      "align": "left",
      "size": "bold",
      "type": "italic"
    },
    "motion": {
      "enter": "turn",
      "leave": "turn",
      "text": "fade",
      "easing": "soft"
    }
  }
];
