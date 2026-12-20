export default [
  "(defun life-seed ()\n  (set-grid 0)\n  (setf *neighborhood* :moore)\n  (set-cells '((3 2) (4 2) (2 3)\n               (3 3) (3 4))\n             1))",
  "(defun life-next ()\n  (*let ((n (neighbor-count)))\n    (set-grid\n      (if!! (=!! n 3)\n            1\n            (if!! (=!! n 2)\n                  *automata-grid*\n                  0)))))",
  "(defun life-demo (&optional (steps 8))\n  (life-seed)\n  (dotimes (generation (1+ steps))\n    (format t \"~&GENERATION ~2,'0D~%\"\n            generation)\n    (view 8 8)\n    (when (< generation steps)\n      (life-next))))\n\n(life-demo 8)"
];
