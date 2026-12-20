export const entries = [
  {
    "id": "welcome",
    "title": "Welcome",
    "body": "Welcome to the Connection Machine exhibit. This is the CM-2, a parallel supercomputer built by Thinking Machines. Select a hotspot to learn how the processors worked together, and what the blinking lights showed. In the Research Lab, you can also visit the programmer’s workstation.",
    "audio": "assets/audio/CM2Narration-welcome.m4a"
  },
  {
    "id": "cabinet",
    "title": "Parallel Processors",
    "body": "A fully configured Connection Machine CM-2 had 65,536 one-bit processors. A single instruction could act on many pieces of data at once. That made the machine well suited to problems that could be divided into many similar tasks.",
    "position": [
      -1.49,
      1.72,
      0.24
    ],
    "view": [
      -1.65,
      1.63,
      1.75
    ],
    "audio": "assets/audio/CM2Narration-cabinet.m4a"
  },
  {
    "id": "lights",
    "title": "Blinking Lights",
    "body": "The red lights could show the state of the processor array. On a fully configured CM-2, each light represented a group of sixteen processors. Software could also control the lights directly. The patterns you see here are a recreation.",
    "position": [
      -0.52,
      1.25,
      0.28
    ],
    "view": [
      -0.26,
      1.63,
      1.75
    ],
    "audio": "assets/audio/CM2Narration-lights.m4a"
  },
  {
    "id": "terminal",
    "title": "Lab Workstation",
    "body": "Programmers used a separate front-end computer to write programs and send work to the Connection Machine. This recreated workstation shows Star Lisp source code and generations of Conway’s Game of Life. Each cell updates from its neighbors, an example of a problem that can be split into many parallel tasks.",
    "position": [
      1.05,
      1.48,
      -0.77
    ],
    "view": [
      0.22,
      1.63,
      0.47
    ],
    "audio": "assets/audio/CM2Narration-terminal.m4a",
    "roomOnly": true
  }
];
