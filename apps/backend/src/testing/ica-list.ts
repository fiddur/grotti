import type { IcaRow, Sending } from '../services/ica-rules.ts'
import type { IcaList } from '../services/ica-sync.ts'

import { rowWith } from '../services/ica-rules.ts'

type Row = Omit<IcaRow, 'id'>

export const openIcaList = () => {
  const rows = new Map<string, IcaRow>()
  const read = new Map<string, IcaRow>()
  const removed = new Set<string>()
  const [sent, made]: [Sending[], { count: number }] = [[], { count: 0 }]
  const between: (() => Promise<unknown> | void)[] = []
  const pause = async () => {
    await between.shift()?.()
  }

  const change = (id: string, to: Partial<Row>) => {
    const row = rows.get(id)
    if (row !== undefined) rows.set(id, { ...row, ...to })
  }

  const remove = (id: string) => {
    removed.add(id)
    rows.delete(id)
  }

  const list = { name: 'Hemma', leaves_out_rows: false }

  const ica: IcaList = {
    read: async () => {
      await pause()
      read.clear()
      for (const [id, row] of rows) read.set(id, row)

      return { name: list.name, rows: list.leaves_out_rows ? undefined : [...rows.values()] }
    },
    send: async (sending) => {
      await pause()
      sent.push(sending)
      for (const { id, name, quantity, is_ticked } of sending.created) {
        if (removed.has(id) || rows.has(id)) continue
        rows.set(id, { id, name, amount: quantity?.amount ?? null, unit: quantity?.unit ?? null, is_ticked })
      }
      for (const { id, to } of sending.changed) {
        const [row, before] = [rows.get(id), read.get(id)]
        if (row === undefined || before === undefined) continue
        const changed = rowWith(before, to)
        rows.set(id, { ...changed, amount: changed.amount ?? row.amount, unit: changed.unit ?? row.unit })
      }
      for (const id of sending.deleted) remove(id)
    },
  }

  return {
    ica,
    list,
    sent,
    between,
    change,
    ids: () => [...rows.keys()],
    idOf: (name: string) => [...rows.values()].find((row) => row.name === name)?.id ?? '',
    add: (name: string, more: Partial<Row> = {}) => {
      made.count += 1
      const id = `ICA-${String(made.count)}`
      rows.set(id, { id, name, amount: null, unit: null, is_ticked: false, ...more })

      return id
    },
    isTicked: (id: string) => rows.get(id)?.is_ticked === true,
    remove,
    shown: () =>
      [...rows.values()]
        .map(({ name, amount, unit, is_ticked }) =>
          [is_ticked ? 'x' : '', name, amount, unit].filter((part) => part !== null && part !== '').join(' '),
        )
        .toSorted(),
  }
}
