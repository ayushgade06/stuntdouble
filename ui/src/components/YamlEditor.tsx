import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, syntaxHighlighting, indentOnInput, bracketMatching, foldGutter } from '@codemirror/language'
import { yaml } from '@codemirror/lang-yaml'
import { tags as t } from '@lezer/highlight'

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '12.5px', backgroundColor: 'var(--bg-sunk)', color: 'var(--tx)' },
  '.cm-scroller': { fontFamily: 'var(--f-mono)', lineHeight: '1.65' },
  '.cm-content': { caretColor: 'var(--cyan)', padding: '10px 0' },
  '.cm-gutters': { backgroundColor: 'var(--bg-sunk)', color: 'var(--tx-3)', border: 'none', borderRight: '1px solid var(--line)' },
  '.cm-activeLine': { backgroundColor: 'rgb(255 255 255 / 0.025)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--tx)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'rgb(92 200 232 / 0.25) !important' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--cyan)' },
  '.cm-foldGutter span': { color: 'var(--tx-3)' },
  '.cm-flash': { backgroundColor: 'rgb(245 165 36 / 0.18)', transition: 'background-color 1s' },
}, { dark: true })

const highlight = HighlightStyle.define([
  { tag: [t.propertyName, t.definition(t.propertyName)], color: 'var(--cyan)' },
  { tag: t.string, color: '#a5d6a7' },
  { tag: [t.number, t.bool, t.null], color: '#f5c26b' },
  { tag: t.comment, color: '#6f7885', fontStyle: 'italic' },
  { tag: [t.keyword, t.atom], color: '#c4a7ff' },
  { tag: [t.punctuation, t.separator], color: 'var(--tx-3)' },
])

export interface YamlEditorHandle { gotoLine: (line: number) => void }

/** CodeMirror 6 YAML editor. Controlled by `value`; external changes (e.g. reload) replace the document. */
export const YamlEditor = forwardRef<YamlEditorHandle, { value: string; onChange: (v: string) => void; readOnly?: boolean; onSave?: () => void; label: string }>(
  function YamlEditor({ value, onChange, readOnly, onSave, label }, ref) {
    const host = useRef<HTMLDivElement>(null)
    const view = useRef<EditorView | null>(null)
    const cb = useRef({ onChange, onSave })
    cb.current = { onChange, onSave }

    useEffect(() => {
      const v = new EditorView({
        parent: host.current!,
        state: EditorState.create({
          doc: value,
          extensions: [
            lineNumbers(), foldGutter(), highlightActiveLine(), highlightActiveLineGutter(), drawSelection(), history(),
            indentOnInput(), bracketMatching(), yaml(), syntaxHighlighting(highlight), theme,
            EditorState.readOnly.of(!!readOnly), EditorView.editable.of(!readOnly),
            EditorView.contentAttributes.of({ 'aria-label': label }),
            keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => { cb.current.onSave?.(); return true } }, indentWithTab, ...defaultKeymap, ...historyKeymap]),
            EditorView.updateListener.of((u) => { if (u.docChanged) cb.current.onChange(u.state.doc.toString()) }),
          ],
        }),
      })
      view.current = v
      return () => { v.destroy(); view.current = null }
    }, [readOnly]) // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
      const v = view.current
      if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
    }, [value])

    useImperativeHandle(ref, () => ({
      gotoLine: (line: number) => {
        const v = view.current
        if (!v) return
        const l = v.state.doc.line(Math.max(1, Math.min(line, v.state.doc.lines)))
        v.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'start', yMargin: 24 }) })
        v.focus()
      },
    }))

    return <div ref={host} className="yaml-editor" />
  },
)
