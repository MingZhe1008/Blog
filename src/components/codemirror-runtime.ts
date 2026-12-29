// Imported only in the browser. Bundle the editor and its mode and add-ons
// together so opening the editor does not pay for four serial requests.
import CodeMirror from "codemirror";
import "codemirror/mode/markdown/markdown";
import "codemirror/addon/edit/continuelist";
import "codemirror/addon/selection/mark-selection";

export default CodeMirror;
