// Local Qwen generations, including six studies with editorial copy and branch labels.
export const reserve = [
  {
    "brand": "The Echoes",
    "title": "Shadows & Sun",
    "intro": "Choose a borrowed identity for a town where shadows vote.",
    "paper": "#1a150f",
    "ink": "#e8dcd3",
    "accent": "#ff6b6b",
    "font": "serif",
    "tree": {
      "boxes": "PGRPCC",
      "brand": "21",
      "title": "21",
      "intro": "21",
      "art": "3345",
      "story": "3345",
      "button": "3345",
      "widgets": [
        {
          "kind": "meter",
          "at": "3345"
        },
        {
          "kind": "meter",
          "at": "3345"
        }
      ]
    },
    "surfaces": [
      {
        "method": "hull",
        "points": "560 120 870 330 190 440 610 330 360 520",
        "color": "#e8dcd3",
        "finish": "satin",
        "axis": "x",
        "motion": "00010",
        "copies": "5"
      },
      {
        "method": "skin",
        "points": "240 600 870 300 190 440 610 300",
        "color": "#ff6b6b",
        "finish": "wire",
        "axis": "x",
        "motion": "00020",
        "copies": "3"
      }
    ],
    "states": {
      "A": {
        "message": "The library has two voices left.",
        "action": "Borrow Mara",
        "next": "B",
        "effect": "shrink",
        "alternate": "Wake the mayor"
      },
      "B": {
        "message": "You are Mara. Every book knows you by name.",
        "action": "Open the library",
        "next": "C",
        "effect": "invert"
      },
      "C": {
        "message": "Your shadow has declared tomorrow a holiday.",
        "action": "Return the voice",
        "next": "A",
        "effect": "freeze"
      }
    }
  },
  {
    "brand": "Volcanic Winter",
    "title": "Crater Crave OS",
    "intro": "At the edge of the crater, the steam has started to sing.",
    "paper": "#FFD700",
    "ink": "#333333",
    "accent": "#FF4500",
    "font": "mono",
    "tree": {
      "boxes": "RSPG",
      "brand": "21",
      "title": "21",
      "intro": "21",
      "art": "1",
      "story": "21",
      "button": "22",
      "widgets": [
        {
          "kind": "ticker",
          "at": "1"
        },
        {
          "kind": "meter",
          "at": "3"
        }
      ]
    },
    "surfaces": [
      {
        "method": "hull",
        "points": "555 890 200 650 400 400 700 555 100 500 100",
        "color": "#FFFFFF",
        "finish": "wire",
        "axis": "x",
        "motion": "02784",
        "copies": "3"
      },
      {
        "method": "sweep",
        "points": "555 890 200 650 400 400 700 555 100 500 100",
        "color": "#E0FFFF",
        "finish": "wire",
        "axis": "y",
        "motion": "02784",
        "copies": "3"
      }
    ],
    "states": {
      "A": {
        "message": "A signal is rising through the ash.",
        "action": "Follow the heat",
        "next": "B",
        "effect": "shrink",
        "alternate": "Ride the steam"
      },
      "B": {
        "message": "The heat travels north beneath a city of glass.",
        "action": "Turn the dial",
        "next": "C",
        "effect": "shrink"
      },
      "C": {
        "message": "A cloud of warm snow settles on the station.",
        "action": "Cool the core",
        "next": "A",
        "effect": "shrink"
      }
    }
  },
  {
    "brand": "SATELLITE",
    "title": "Echoes",
    "intro": "A silent satellite wants to join your orbit.",
    "paper": "#F0F4F8",
    "ink": "#1A1A20",
    "accent": "#C0C0C0",
    "font": "serif",
    "tree": {
      "boxes": "PGPRCGCS",
      "brand": "23",
      "title": "1",
      "intro": "3",
      "art": "5",
      "story": "4",
      "button": "3",
      "widgets": [
        {
          "kind": "badge",
          "at": "1"
        },
        {
          "kind": "badge",
          "at": "2"
        }
      ]
    },
    "surfaces": [
      {
        "method": "ribbon",
        "points": "000 450 600 900 900 700",
        "color": "#a8c0d0",
        "finish": "chrome",
        "axis": "x",
        "motion": "00000",
        "copies": "5"
      },
      {
        "method": "ribbon",
        "points": "000 900 550 350 450 800",
        "color": "#2a1a10",
        "finish": "chrome",
        "axis": "y",
        "motion": "50000",
        "copies": "5"
      }
    ],
    "states": {
      "A": {
        "message": "Two signals. One available channel.",
        "action": "Answer the ring",
        "next": "B",
        "effect": "melt",
        "alternate": "Follow the stars"
      },
      "B": {
        "message": "The ring folds itself into a tiny silver moon.",
        "action": "Fold the sky",
        "next": "C",
        "effect": "freeze"
      },
      "C": {
        "message": "There is a second Earth behind the first.",
        "action": "Call home",
        "next": "B",
        "effect": "melt"
      }
    }
  },
  {
    "brand": "Insecta",
    "title": "Orchestra",
    "intro": "Tune an orchestra of insects under a violet sky.",
    "paper": "#0a0a0f",
    "ink": "#ffffff",
    "accent": "#8b0000",
    "font": "sans",
    "tree": {
      "boxes": "PGRPSCGG",
      "brand": "21",
      "title": "1",
      "intro": "3",
      "art": "4",
      "story": "5",
      "button": "21",
      "widgets": [
        {
          "kind": "rule",
          "at": "1"
        },
        {
          "kind": "rule",
          "at": "2"
        }
      ]
    },
    "surfaces": [
      {
        "method": "revolve",
        "points": "143 055 436 632 750 813",
        "color": "#c00a00",
        "finish": "chrome",
        "axis": "z",
        "motion": "09078",
        "copies": "8"
      },
      {
        "method": "revolve",
        "points": "143 055 344 663 776 842",
        "color": "#a0a0c0",
        "finish": "glass",
        "axis": "z",
        "motion": "09078",
        "copies": "8"
      }
    ],
    "states": {
      "A": {
        "message": "The conductor has six hands.",
        "action": "Cue the cicadas",
        "next": "C",
        "effect": "invert",
        "alternate": "Cue the bees"
      },
      "B": {
        "message": "The bees hum a chord that bends the horizon.",
        "action": "Take a bow",
        "next": "C",
        "effect": "mirror"
      },
      "C": {
        "message": "Every window starts to rattle in unison.",
        "action": "Repeat the chorus",
        "next": "A",
        "effect": "invert"
      }
    }
  },
  {
    "brand": "Medi-Medley",
    "title": "Arise!",
    "intro": "The oldest arcade above the clouds accepts only wishes.",
    "paper": "#0a0f14",
    "ink": "#ffffff",
    "accent": "#8b00ff",
    "font": "serif",
    "tree": {
      "boxes": "GCRPSGCR",
      "brand": "512",
      "title": "512",
      "intro": "251",
      "art": "331",
      "story": "111",
      "button": "111",
      "widgets": [
        {
          "kind": "clock",
          "at": "1234"
        },
        {
          "kind": "stamp",
          "at": "543"
        }
      ]
    },
    "surfaces": [
      {
        "method": "revolve",
        "points": "200 673 007 309 512",
        "color": "#c0ff88",
        "finish": "chrome",
        "axis": "y",
        "motion": "45900",
        "copies": "3"
      },
      {
        "method": "revolve",
        "points": "250 890 107 555 646",
        "color": "#ff33a3",
        "finish": "glass",
        "axis": "z",
        "motion": "51200",
        "copies": "3"
      }
    ],
    "states": {
      "A": {
        "message": "Your last token is glowing.",
        "action": "Trade it",
        "next": "C",
        "effect": "invert",
        "alternate": "Keep it"
      },
      "B": {
        "message": "A tiny wheel begins to count backwards.",
        "action": "Turn the wheel",
        "next": "C",
        "effect": "invert"
      },
      "C": {
        "message": "A new floor appears under your feet.",
        "action": "Take a chance",
        "next": "B",
        "effect": "invert"
      }
    }
  },
  {
    "brand": "Discarded Dreams",
    "title": "Choose New Law",
    "intro": "Your dream starts over each time you change the law.",
    "paper": "#FF0000",
    "ink": "#111111",
    "accent": "#00FF00",
    "font": "mono",
    "tree": {
      "boxes": "RSCGCPGC",
      "brand": "21",
      "title": "13",
      "intro": "24",
      "art": "5",
      "story": "3",
      "button": "4",
      "widgets": [
        {
          "kind": "stamp",
          "at": "123"
        },
        {
          "kind": "badge",
          "at": "45"
        }
      ]
    },
    "surfaces": [
      {
        "method": "skin",
        "points": "192 750 309 455 900 555",
        "color": "#F0E68B",
        "finish": "chrome",
        "axis": "x",
        "motion": "50000",
        "copies": "5"
      },
      {
        "method": "skin",
        "points": "200 600 809 255 500 900 455",
        "color": "#C4DDE2",
        "finish": "glass",
        "axis": "x",
        "motion": "10000",
        "copies": "2"
      }
    ],
    "states": {
      "A": {
        "message": "Pick a rule for this universe.",
        "action": "Reverse rain",
        "next": "B",
        "effect": "bloom",
        "alternate": "Rescind gravity"
      },
      "B": {
        "message": "The floor sends a red rainstorm up to the sky.",
        "action": "Open a door",
        "next": "C",
        "effect": "melt"
      },
      "C": {
        "message": "Stars dissolve like confetti in a glass jar.",
        "action": "Wake up",
        "next": "A",
        "effect": "bloom"
      }
    }
  },
  {
    "brand": "DesertPhone",
    "title": "Silica Vibe",
    "intro": "Touch the glass to listen.",
    "paper": "#ffffff",
    "ink": "#000000",
    "accent": "#b30000",
    "font": "mono",
    "tree": {
      "boxes": "PPGGCCG",
      "brand": "21",
      "title": "5",
      "intro": "4",
      "art": "3",
      "story": "2",
      "button": "1",
      "widgets": [
        {
          "kind": "ticker",
          "at": "1"
        },
        {
          "kind": "ticker",
          "at": "2"
        }
      ]
    },
    "surfaces": [
      {
        "method": "skin",
        "points": "270 900 187 150 946 927 000",
        "color": "#000000",
        "finish": "chrome",
        "axis": "z",
        "motion": "18000",
        "copies": "3"
      },
      {
        "method": "skin",
        "points": "270 900 557 558 113 116 129 492 699 550",
        "color": "#ffffff",
        "finish": "glass",
        "axis": "z",
        "motion": "50000",
        "copies": "3"
      }
    ],
    "states": {
      "A": {
        "message": "Welcome to the silent canyon.",
        "action": "start_exploration",
        "next": "B",
        "effect": "freeze",
        "alternate": "start_exploration"
      },
      "B": {
        "message": "Your pet is awake in booth 402.",
        "action": "adopt_pet",
        "next": "C",
        "effect": "shrink"
      },
      "C": {
        "message": "The city sleeps. You must choose now.",
        "action": "close_app",
        "next": "A",
        "effect": "shrink"
      }
    }
  },
  {
    "brand": "OrchestraOfMaggots",
    "title": "The Insect Symphony",
    "intro": "Blast off!",
    "paper": "#8bc34a",
    "ink": "#000000",
    "accent": "#ffd700",
    "font": "mono",
    "tree": {
      "boxes": "PRCSPSPP",
      "brand": "1234",
      "title": "5432",
      "intro": "1234",
      "art": "3211",
      "story": "2113",
      "button": "1234",
      "widgets": [
        {
          "kind": "meter",
          "at": "1"
        },
        {
          "kind": "meter",
          "at": "2"
        }
      ]
    },
    "surfaces": [
      {
        "method": "skin",
        "points": "000 990 409 550 304 614",
        "color": "#000080",
        "finish": "glass",
        "axis": "x",
        "motion": "50000",
        "copies": "3"
      },
      {
        "method": "skin",
        "points": "000 990 428 614 526",
        "color": "#ff0000",
        "finish": "chrome",
        "axis": "y",
        "motion": "60000",
        "copies": "3"
      }
    ],
    "states": {
      "A": {
        "message": "Welcome to the hive. You chose 'Change Our Dance'.",
        "action": "Enter Hive",
        "next": "B",
        "effect": "bloom",
        "alternate": "Exit Now"
      },
      "B": {
        "message": "The law of wings takes hold. All vibrate in time.",
        "action": "Wiggle On",
        "next": "C",
        "effect": "split"
      },
      "C": {
        "message": "Silence reigns. The melody fades gently.",
        "action": "Stay Quiet",
        "next": "A",
        "effect": "freeze"
      }
    }
  },
  {
    "brand": "Spectre",
    "title": "The Cipher Vault",
    "intro": "Enter the silent room of memory.",
    "paper": "#F5F5DC",
    "ink": "#000000",
    "accent": "#8B0000",
    "font": "mono",
    "tree": {
      "boxes": "CSCSPPG",
      "brand": "123",
      "title": "45",
      "intro": "123",
      "art": "21",
      "story": "211",
      "button": "2112",
      "widgets": [
        {
          "kind": "clock",
          "at": "2123"
        },
        {
          "kind": "stamp",
          "at": "2124"
        }
      ]
    },
    "surfaces": [
      {
        "method": "ribbon",
        "points": "000 990 607 400 000 530 100 100",
        "color": "#808000",
        "finish": "glass",
        "axis": "x",
        "motion": "15000",
        "copies": "1"
      },
      {
        "method": "ribbon",
        "points": "000 990 607 400 000 530 100 100",
        "color": "#808000",
        "finish": "chrome",
        "axis": "z",
        "motion": "25000",
        "copies": "2"
      },
      {
        "method": "ribbon",
        "points": "000 990 607 400 000 530 100 100 150 600",
        "color": "#FF0000",
        "finish": "glass",
        "axis": "x",
        "motion": "18000",
        "copies": "2"
      }
    ],
    "states": {
      "A": {
        "message": "You stand before the veil.",
        "action": "unveil",
        "next": "B",
        "effect": "freeze",
        "alternate": "ignore"
      },
      "B": {
        "message": "A silent guardian sleeps.",
        "action": "enter",
        "next": "C",
        "effect": "twirl"
      },
      "C": {
        "message": "The truth is locked away.",
        "action": "leave",
        "next": "A",
        "effect": "shrink"
      }
    }
  },
  {
    "brand": "Echo",
    "title": "Memory Garden",
    "intro": "Select a lost memory to begin.",
    "paper": "#FFFFFF",
    "ink": "#000000",
    "accent": "#FFA500",
    "font": "mono",
    "tree": {
      "boxes": "RGSPCGCR",
      "brand": "1234",
      "title": "1234",
      "intro": "512",
      "art": "1234",
      "story": "1234",
      "button": "512",
      "widgets": [
        {
          "kind": "stamp",
          "at": "1234"
        },
        {
          "kind": "stamp",
          "at": "1234"
        }
      ]
    },
    "surfaces": [
      {
        "method": "revolve",
        "points": "000 990 999 600 000 750 000",
        "color": "#000000",
        "finish": "glass",
        "axis": "z",
        "motion": "50000",
        "copies": "1"
      },
      {
        "method": "revolve",
        "points": "000 990 999 600 120 000 750 000",
        "color": "#FFA500",
        "finish": "chrome",
        "axis": "z",
        "motion": "50000",
        "copies": "2"
      }
    ],
    "states": {
      "A": {
        "message": "Silence fills the garden.",
        "action": "enter",
        "next": "B",
        "effect": "freeze",
        "alternate": "start"
      },
      "B": {
        "message": "A voice whispers in your ear.",
        "action": "continue",
        "next": "C",
        "effect": "split"
      },
      "C": {
        "message": "The story ends here. You have returned.",
        "action": "exit",
        "next": "A",
        "effect": "shrink"
      }
    }
  },
  {
    "brand": "AquaVision",
    "title": "Underwater Cinema",
    "intro": "Dive to view an impossible film.",
    "paper": "#101010",
    "ink": "#FFFFFF",
    "accent": "#E0F7FA",
    "font": "mono",
    "tree": {
      "boxes": "RSCSPPGC",
      "brand": "2135",
      "title": "2145",
      "intro": "2155",
      "art": "2134",
      "story": "2144",
      "button": "2154",
      "widgets": [
        {
          "kind": "history",
          "at": "2134"
        },
        {
          "kind": "meter",
          "at": "2134"
        }
      ]
    },
    "surfaces": [
      {
        "method": "sweep",
        "points": "000 600 099 500 900",
        "color": "#F0F0F0",
        "finish": "glass",
        "axis": "z",
        "motion": "90000",
        "copies": "5"
      },
      {
        "method": "sweep",
        "points": "050 600 509 400 505",
        "color": "#1A1A1A",
        "finish": "glass",
        "axis": "z",
        "motion": "10000",
        "copies": "3"
      }
    ],
    "states": {
      "A": {
        "message": "Your request is processed.",
        "action": "Enter Story",
        "next": "B",
        "effect": "shrink",
        "alternate": "View Gallery"
      },
      "B": {
        "message": "Impossible items found.",
        "action": "Order Ticket",
        "next": "C",
        "effect": "split"
      },
      "C": {
        "message": "Ticket delivered.",
        "action": "Enter Room",
        "next": "A",
        "effect": "shrink"
      }
    }
  },
  {
    "brand": "Nebula Transit",
    "title": "Lost Horizons",
    "intro": "Travel to a memory only you feel.",
    "paper": "#051203",
    "ink": "#F4D087",
    "accent": "#00E5FF",
    "font": "mono",
    "tree": {
      "boxes": "SRSPPCSG",
      "brand": "2",
      "title": "3",
      "intro": "1",
      "art": "2",
      "story": "4",
      "button": "2",
      "widgets": [
        {
          "kind": "ticker",
          "at": "3"
        },
        {
          "kind": "ticker",
          "at": "4"
        }
      ]
    },
    "surfaces": [
      {
        "method": "sweep",
        "points": "000 900 109 062 900 118",
        "color": "#c0c0c0",
        "finish": "chrome",
        "axis": "x",
        "motion": "50000",
        "copies": "5"
      },
      {
        "method": "sweep",
        "points": "000 900 109 062 900 118",
        "color": "#c0c0c0",
        "finish": "chrome",
        "axis": "z",
        "motion": "50000",
        "copies": "5"
      }
    ],
    "states": {
      "A": {
        "message": "You are at the starting point of memory.",
        "action": "Continue Journey",
        "next": "B",
        "effect": "shrink",
        "alternate": "Rest and Begin"
      },
      "B": {
        "message": "The golden sky has faded.",
        "action": "Enter Memory",
        "next": "C",
        "effect": "freeze"
      },
      "C": {
        "message": "Time rewinds to the moon's birth.",
        "action": "Return Home",
        "next": "A",
        "effect": "shrink"
      }
    }
  },
  {
    "brand": "Coral",
    "title": "Sculpted Dreamer",
    "intro": "Where bread becomes dimensions.",
    "paper": "#F5F5DC",
    "ink": "#000000",
    "accent": "#FFD700",
    "font": "mono",
    "tree": {
      "boxes": "CRRSPPSS",
      "brand": "1234",
      "title": "455",
      "intro": "1234",
      "art": "455",
      "story": "21",
      "button": "1234",
      "widgets": [
        {
          "kind": "stamp",
          "at": "2"
        },
        {
          "kind": "ticker",
          "at": "5"
        }
      ]
    },
    "surfaces": [
      {
        "method": "skin",
        "points": "330 750 018 450 215 600 950 700",
        "color": "#c0e0f0",
        "finish": "glass",
        "axis": "x",
        "motion": "00099",
        "copies": "2"
      },
      {
        "method": "fold",
        "points": "350 750 028 380 200 300 400",
        "color": "#dcdcdc",
        "finish": "ink",
        "axis": "y",
        "motion": "00099",
        "copies": "3"
      }
    ],
    "states": {
      "A": {
        "message": "The dough breathes in silence.",
        "action": "Descend",
        "next": "B",
        "effect": "melt",
        "alternate": "Ascend"
      },
      "B": {
        "message": "Golden crusts bloom gently.",
        "action": "Explore",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "Dark crumbs ripple deep.",
        "action": "Collect",
        "next": "B",
        "effect": "split"
      }
    }
  },
  {
    "brand": "Nyx-Train",
    "title": "Welcome",
    "intro": "Travel through eternity safe.",
    "paper": "#05050f",
    "ink": "#ffffff",
    "accent": "#2a8cc5",
    "font": "sans",
    "tree": {
      "boxes": "CSPRGGCC",
      "brand": "21",
      "title": "3",
      "intro": "4",
      "art": "5",
      "story": "21",
      "button": "345",
      "widgets": [
        {
          "kind": "clock",
          "at": "12"
        },
        {
          "kind": "meter",
          "at": "4"
        }
      ]
    },
    "surfaces": [
      {
        "method": "skin",
        "points": "120 780 558 180 000 999 150",
        "color": "#f0f4f8",
        "finish": "glass",
        "axis": "x",
        "motion": "09000",
        "copies": "3"
      },
      {
        "method": "skin",
        "points": "120 780 558 180 000 999 150",
        "color": "#f0f4f8",
        "finish": "glass",
        "axis": "x",
        "motion": "09000",
        "copies": "3"
      }
    ],
    "states": {
      "A": {
        "message": "You are on the track.",
        "action": "B",
        "next": "B",
        "effect": "shrink",
        "alternate": "C"
      },
      "B": {
        "message": "The deal is sealed.",
        "action": "D",
        "next": "C",
        "effect": "shrink"
      },
      "C": {
        "message": "You have landed.",
        "action": "E",
        "next": "B",
        "effect": "shrink"
      }
    }
  },
  {
    "brand": "Eternity",
    "title": "The Ticket",
    "intro": "Your final transit.",
    "paper": "#FDFCF9",
    "ink": "#121212",
    "accent": "#808080",
    "font": "serif",
    "tree": {
      "boxes": "CSPGPGCP",
      "brand": "21",
      "title": "22",
      "intro": "23",
      "art": "24",
      "story": "25",
      "button": "21",
      "widgets": [
        {
          "kind": "history",
          "at": "1"
        },
        {
          "kind": "history",
          "at": "2"
        }
      ]
    },
    "surfaces": [
      {
        "method": "fold",
        "points": "343 880 979 666 925 000",
        "color": "#121212",
        "finish": "satin",
        "axis": "x",
        "motion": "09090",
        "copies": "5"
      },
      {
        "method": "fold",
        "points": "343 880 979 666 925 000",
        "color": "#FFFFFF",
        "finish": "satin",
        "axis": "x",
        "motion": "05050",
        "copies": "5"
      }
    ],
    "states": {
      "A": {
        "message": "Welcome to Eternity.",
        "action": "Enter A",
        "next": "B",
        "effect": "shrink",
        "alternate": "Exit B"
      },
      "B": {
        "message": "The Station of Dust",
        "action": "Walk West",
        "next": "C",
        "effect": "bloom"
      },
      "C": {
        "message": "The Garden of Light",
        "action": "Exit C",
        "next": "A",
        "effect": "shrink"
      }
    }
  }
];
