import type { Lang, LangName, Thing } from '@grotti/shared'

import { hasId, isSameName, langs, namesBeside, readNumber, sectionsIn } from '@grotti/shared'
import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Comments } from '../comments.tsx'
import { newId } from '../copy/new-id.ts'
import { Dialog, focusSomewhere } from '../dialog.tsx'
import { Button, Choice, Form, Switch, TextField } from '../form.tsx'
import { Goods } from '../ica/goods.tsx'
import { Icon } from '../icons.tsx'
import { KeptChoice } from '../kept.tsx'
import { useInOrder } from '../keys.ts'
import { Line } from '../line.tsx'
import { amountIn } from '../lists/words.ts'
import { MergeDialog } from '../merge.tsx'
import { isIcaName, langName, langOptions, namesChanged, namesToAskFor } from '../names-in.ts'
import { Card, Page, useTitle } from '../page.tsx'
import { amountInput, countInput, readAmount } from './amounts.ts'
import { namesAfter } from './names.ts'
import { PlaceDialog, StockCard } from './stock.tsx'
import { keepListFor, listFor, listsFor } from './to-list.ts'
import { deedOfThing, findIn, howMuch, inTotal, onListsOf, stockHere, whereAll } from './words.ts'

interface InThing {
  here: Here
  pantry: ShownPantry
  thing: Thing
}

const DENSEST = 3000
const MOST_NAMES = 30
const LONGEST_NAME = 200

const NamesIn = ({
  here,
  thing,
  names,
  onNames,
}: {
  here: Here
  thing: Thing
  names: readonly LangName[]
  onNames: (names: LangName[]) => void
}) => {
  const { say, lang: spoken } = here
  const others = langs.filter((lang) => !names.some((one) => one.lang === lang))
  const add = (chosen: string) =>
    onNames([...names, ...others.flatMap((lang) => (lang === chosen ? [{ lang, name: '' }] : []))])

  const change = (changed: LangName) =>
    onNames(names.map((one) => (one.lang === changed.lang ? changed : one)))
  const isNew = ({ lang, name }: LangName) =>
    name !== (thing.lang_names?.find((one) => one.lang === lang)?.name ?? '')
  const written = useRef(new Set<Lang>())
  for (const one of names) if (isNew(one)) written.current.add(one.lang)
  const isAsIca = (lang: Lang) =>
    isIcaName(
      thing,
      lang,
      here.lists.map(({ list }) => list),
    )

  return (
    <>
      {names.map(({ lang, name }) => (
        <Fragment key={lang}>
          <TextField
            label={say('name_in', { lang: langName(lang, spoken) })}
            value={name}
            onValue={(now) => change({ lang, name: now })}
            autocomplete="off"
            maxLength={LONGEST_NAME}
          />
          {written.current.has(lang) && isAsIca(lang) ? (
            <Goods
              here={here}
              written={isNew({ lang, name }) ? name : ''}
              onPick={(picked) => change({ lang, name: picked })}
            />
          ) : null}
        </Fragment>
      ))}
      {others.length === 0 ? null : (
        <Choice
          label={say('add_name_in')}
          hint={say('add_name_in_text')}
          value=""
          options={[{ value: '', label: say('which_lang') }, ...langOptions(others, spoken)]}
          onValue={add}
        />
      )}
    </>
  )
}

const wrongWith = (names: readonly string[]): 'too_many_names' | 'too_long_name' | undefined => {
  if (names.length > MOST_NAMES) return 'too_many_names'

  return names.some((name) => name.length > LONGEST_NAME) ? 'too_long_name' : undefined
}

const Details = ({ here, pantry, thing, onClose }: InThing & { onClose: () => void }) => {
  const { say, live, households, lists } = here
  const [before] = useState({
    name: thing.name,
    lang_names: namesToAskFor(
      thing,
      lists.map(({ list }) => list),
    ),
    other_names: thing.other_names.join(', '),
    note: thing.note,
    section_id: thing.section_id ?? '',
    weight:
      thing.grams_per_dl === null ? '' : amountIn(here, null, [{ amount: thing.grams_per_dl, unit: null }]),
    always_at_home: thing.always_at_home,
  })
  const [now, setNow] = useState(before)
  const [problem, setProblem] = useState<string>()
  const runsIt = households.some(({ id, role }) => id === pantry.household_id && role === 'runs')
  const put = (change: Partial<typeof before>) => setNow((one) => ({ ...one, ...change }))

  const save = () => {
    const grams_per_dl = now.weight.trim() === '' ? 0 : readNumber(now.weight)
    const isWeightWritten = now.weight !== before.weight
    if (isWeightWritten && (grams_per_dl === undefined || grams_per_dl > DENSEST)) {
      return setProblem(say('weight_wrong'))
    }
    const other_names = namesAfter(thing.other_names, before.other_names, now.other_names)
    const wrong = wrongWith(other_names)
    if (wrong !== undefined) return setProblem(say(wrong))
    const lang_names = namesChanged(before.lang_names, now.lang_names)
    const change = {
      ...(now.name.trim() === before.name ? {} : { name: now.name.trim() }),
      ...(lang_names.length === 0 ? {} : { lang_names }),
      ...(now.other_names === before.other_names ? {} : { other_names }),
      ...(now.note.trim() === before.note ? {} : { note: now.note.trim() }),
      ...(now.section_id === before.section_id ? {} : { section_id: now.section_id }),
      ...(isWeightWritten && grams_per_dl !== undefined ? { grams_per_dl } : {}),
      ...(now.always_at_home === before.always_at_home ? {} : { always_at_home: now.always_at_home }),
    }
    if (Object.keys(change).length > 0) {
      void live.make({ operation: 'update_thing', input: { thing_id: thing.id, ...change } })
    }

    return onClose()
  }

  return (
    <Dialog title={say('name_and_more')} say={say} onClose={onClose}>
      <Form doing={{ problem }} onSubmit={save}>
        <TextField
          label={say('name')}
          value={now.name}
          onValue={(name) => put({ name })}
          required
          pattern=".*\S.*"
          autocomplete="off"
        />
        <NamesIn
          here={here}
          thing={thing}
          names={now.lang_names}
          onNames={(lang_names) => put({ lang_names })}
        />
        <TextField
          label={say('other_names')}
          hint={say('other_names_text')}
          value={now.other_names}
          onValue={(other_names) => put({ other_names })}
          autocomplete="off"
          maxLength={1000}
        />
        <TextField
          label={say('note')}
          value={now.note}
          onValue={(note) => put({ note })}
          autocomplete="off"
          maxLength={2000}
        />
        <Choice
          label={say('section')}
          value={now.section_id}
          options={[
            { value: '', label: say('no_section') },
            ...sectionsIn(here.lang, pantry.sections).map(({ id, name }) => ({ value: id, label: name })),
          ]}
          onValue={(section_id) => put({ section_id })}
        />
        <TextField
          label={say('weight_of_dl')}
          hint={say('weight_of_dl_text')}
          value={now.weight}
          onValue={(weight) => put({ weight })}
          inputMode="decimal"
          autocomplete="off"
          maxLength={10}
        />
        {runsIt ? (
          <Switch
            label={say('always_at_home')}
            hint={say('always_at_home_text')}
            on={now.always_at_home}
            onChange={(always_at_home) => put({ always_at_home })}
          />
        ) : null}
        <div class="buttons">
          <Button look="main" type="submit">
            {say('save')}
          </Button>
          <Button onClick={onClose}>{say('cancel')}</Button>
        </div>
      </Form>
    </Dialog>
  )
}

const ToList = ({ here, pantry, thing, onClose }: InThing & { onClose: () => void }) => {
  const { say, live } = here
  const { household_id } = pantry
  const own = listsFor(here, household_id)
  const [list_id, setList] = useState(() => listFor(own, household_id)?.id ?? '')
  const [amount, setAmount] = useState('')
  const [problem, setProblem] = useState<string>()

  const save = () => {
    const quantity = readAmount(amount)
    if (quantity === undefined) return setProblem(say('amount_wrong'))
    keepListFor(household_id, list_id)
    void live.make({
      operation: 'add_items',
      input: {
        list_id,
        items: [{ id: newId(), name: thing.name, thing_id: thing.id, ...amountInput(quantity) }],
      },
    })

    return onClose()
  }

  return (
    <Dialog title={say('add_to_a_list')} say={say} onClose={onClose}>
      <Form doing={{ problem }} onSubmit={save}>
        <Choice
          label={say('which_list')}
          value={list_id}
          options={own.map(({ id, name }) => ({ value: id, label: name }))}
          onValue={setList}
        />
        <TextField
          label={say('amount')}
          value={amount}
          onValue={setAmount}
          autocomplete="off"
          maxLength={60}
        />
        <div class="buttons">
          <Button look="main" type="submit">
            {say('add')}
          </Button>
          <Button onClick={onClose}>{say('cancel')}</Button>
        </div>
      </Form>
    </Dialog>
  )
}

const Merge = ({ here, pantry, thing, onClose }: InThing & { onClose: () => void }) => {
  const inAll = (stock: Thing['stock'], grams_per_dl: number | null) => {
    const total = inTotal({ stock, grams_per_dl })

    return total.level === 'not_counted' ? '' : howMuch(here, pantry.household_id, total)
  }

  return (
    <MergeDialog
      here={here}
      one={thing}
      others={pantry.things}
      textOf={(other) =>
        [inAll(other.stock, other.grams_per_dl), whereAll(here, pantry, other)]
          .filter((text) => text !== '')
          .join(', ')
      }
      amountOfBoth={({ kept, gone }) =>
        inAll([...kept.stock, ...gone.stock], kept.grams_per_dl ?? gone.grams_per_dl)
      }
      onMerge={({ id: thing_id, other_id }) => call('merge_things', { thing_id, other_id })}
      onClose={onClose}
    />
  )
}

const More = ({
  here: { say, live },
  thing,
  onMerge,
  onClose,
}: Pick<InThing, 'here' | 'thing'> & { onMerge: () => void; onClose: () => void }) => (
  <Dialog title={thing.name} say={say} onClose={onClose}>
    <ul class="rows">
      <Line icon="merge" title={say('merge')} text={say('merge_thing_text')} onClick={onMerge} />
      <Line
        icon="trash"
        title={say('remove_thing', { name: thing.name })}
        text={say('remove_thing_text')}
        onClick={() => void live.make({ operation: 'remove_thing', input: { thing_id: thing.id } })}
      />
    </ul>
  </Dialog>
)

const howItIs = (here: Here, pantry: ShownPantry, thing: Thing): string => {
  const { say } = here
  const there = stockHere(thing, pantry)
  const [first] = there
  if (first === undefined) return say(thing.stock.length === 0 ? 'never_there' : 'not_there')
  const total = inTotal(thing)
  if (total.level === 'not_counted') {
    return there.length === 1 && first.place_id === null
      ? `${say('not_counted_yet')}.`
      : say('not_counted_there', { places: whereAll(here, pantry, thing) })
  }
  const amount = howMuch(here, pantry.household_id, total)

  if (there.length === 1 && first.place_id === null) return say('at_home_nowhere', { amount })

  return there.length === 1
    ? say('at_home_in_one', { amount, place: whereAll(here, pantry, thing) })
    : say('at_home_in_many', { amount, count: there.length })
}

const About = ({ here, pantry, thing }: InThing) => {
  const { say } = here
  const { name, note, always_at_home } = thing
  const other_names = namesBeside(thing).filter((one) => !isSameName(one, name))
  const on_lists = onListsOf(here, pantry).get(thing.id) ?? []

  return (
    <>
      <p class="soft">
        {[
          howItIs(here, pantry, thing),
          ...(other_names.length === 0 ? [] : [say('also_called', { names: other_names.join(', ') })]),
          ...(always_at_home ? [`${say('always_at_home')}.`] : []),
        ].join(' ')}
      </p>
      {note === '' ? null : <p class="written">{note}</p>}
      {on_lists.length === 0 ? null : (
        <p class="who">
          {on_lists.map(({ list, item }) => (
            <a key={item.id} class="chip" data-still={`on ${item.id}`} href={`/lists/${list.id}/${item.id}`}>
              {[say('on_lists', { lists: list.name }), amountIn(here, list.household_id, item.total)]
                .filter((one) => one !== '')
                .join(', ')}
            </a>
          ))}
        </p>
      )}
    </>
  )
}

const Stocks = ({ here, pantry, thing }: InThing) => {
  const { say, live } = here
  const [isPutting, setPutting] = useState(false)
  const order = pantry.places.map(({ id }) => id)
  const sorted = thing.stock.toSorted(
    (one, other) => order.indexOf(one.place_id ?? '') - order.indexOf(other.place_id ?? ''),
  )
  const stocks = useInOrder(sorted.map((stock) => ({ id: stock.place_id ?? 'none', also_ids: [], stock })))
  const taken = sorted.map(({ place_id }) => place_id)
  const isAlone = taken.length === 0
  const hasMore = isAlone || pantry.places.some(({ id }) => !taken.includes(id))

  return (
    <>
      {sorted.length === 0 ? null : (
        <div class="stocks">
          {stocks.map(({ id, stock }) => (
            <StockCard key={id} here={here} pantry={pantry} thing={thing} stock={stock} />
          ))}
        </div>
      )}
      {hasMore ? (
        <div class="buttons" data-still="put elsewhere">
          <Button look="quiet" icon="plus" onClick={() => setPutting(true)}>
            {say(isAlone ? 'put_somewhere' : 'put_elsewhere')}
          </Button>
        </div>
      ) : null}
      {isPutting ? (
        <PlaceDialog
          here={here}
          pantry={pantry}
          thing={thing}
          title={say(isAlone ? 'put_somewhere' : 'put_elsewhere')}
          label={say('place')}
          not_in={taken}
          action={say('add')}
          onChosen={(where, amount) =>
            void live.make({
              operation: 'set_stock',
              input: { thing_id: thing.id, ...where, ...countInput(amount ?? null) },
            })
          }
          onClose={() => setPutting(false)}
        />
      ) : null}
    </>
  )
}

const OpenThing = ({ here, pantry, thing }: InThing) => {
  const { say, lists } = here
  const [asked, setAsked] = useState<'details' | 'list' | 'more' | 'merge'>()
  const hasLists = lists.some(({ list }) => list.household_id === pantry.household_id)
  const close = () => setAsked(undefined)
  useTitle(thing.name)

  return (
    <>
      <header class="page-head with-back">
        <a class="round" href="/pantry" aria-label={say('back_to_pantry')}>
          <Icon name="back" />
        </a>
        <div>
          <h1 tabIndex={-1}>{thing.name}</h1>
          <About here={here} pantry={pantry} thing={thing} />
        </div>
        <div class="buttons" data-still="about the thing">
          <Button onClick={() => setAsked('details')}>{say('name_and_more')}</Button>
          {hasLists ? (
            <Button look="main" icon="plus" onClick={() => setAsked('list')}>
              {say('add_to_a_list')}
            </Button>
          ) : null}
        </div>
        <button
          type="button"
          class="round"
          data-still="more about the thing"
          aria-label={say('more_about_thing', { name: thing.name })}
          onClick={() => setAsked('more')}
        >
          <Icon name="more" />
        </button>
      </header>
      {thing.kept === null ? null : (
        <KeptChoice
          here={here}
          kept={thing.kept}
          on={{ thing_id: thing.id }}
          tell={(deed) => deedOfThing(here, pantry, deed, thing.name)}
          who_sees={say('kept_everyone_pantry')}
          onRemoved={() => {}}
        />
      )}
      <Stocks here={here} pantry={pantry} thing={thing} />
      <Card title={say('comments')}>
        <section class="comments">
          <Comments
            here={here}
            comments={thing.comments}
            on={{ thing_id: thing.id }}
            none={say('no_thing_comments')}
          />
        </section>
      </Card>
      {asked === 'details' ? <Details here={here} pantry={pantry} thing={thing} onClose={close} /> : null}
      {asked === 'more' ? (
        <More key="more" here={here} thing={thing} onMerge={() => setAsked('merge')} onClose={close} />
      ) : null}
      {asked === 'merge' ? <Merge here={here} pantry={pantry} thing={thing} onClose={close} /> : null}
      {asked === 'list' ? <ToList here={here} pantry={pantry} thing={thing} onClose={close} /> : null}
    </>
  )
}

const Gone = ({ here, id }: { here: Here; id: string | undefined }) => {
  const { say, live, copy } = here
  const gone = copy.pantries
    .flatMap(({ things }) => things)
    .find((thing) => id !== undefined && hasId(thing, id))

  return (
    <Page
      title={gone === undefined ? say('thing_unknown') : say('thing_gone', { name: gone.name })}
      {...(gone === undefined ? { text: say('thing_gone_text') } : {})}
    >
      <div class="buttons" data-still="gone">
        {gone === undefined ? null : (
          <Button
            look="main"
            onClick={() => void live.make({ operation: 'restore_thing', input: { thing_id: gone.id } })}
          >
            {say('bring_back')}
          </Button>
        )}
        <a class="button plain" href="/pantry">
          {say('back_to_pantry')}
        </a>
      </div>
    </Page>
  )
}

export const ThingPage = ({ here, params: { id } }: { here: Here; params: { id?: string } }) => {
  const { say, pantries, household, households, choose, contact, copy } = here
  const pantry = pantries.find((one) => id !== undefined && findIn(one, id) !== undefined)
  const thing = pantry === undefined || id === undefined ? undefined : findIn(pantry, id)
  const household_id = pantry?.household_id
  const was_there = useRef(thing !== undefined)

  useEffect(() => {
    if (
      household_id !== undefined &&
      household_id !== household?.id &&
      households.some((one) => one.id === household_id)
    ) {
      choose(household_id)
    }
  }, [household_id])

  const is_there = thing !== undefined
  useEffect(() => {
    if (was_there.current !== is_there) focusSomewhere()
    was_there.current = is_there
  }, [is_there])

  if (pantry !== undefined && thing !== undefined) {
    return <OpenThing key={id} here={here} pantry={pantry} thing={thing} />
  }
  if (contact === 'asking' || (copy.read_by === null && contact === 'good')) {
    return <p class="soft">{say('waiting')}</p>
  }

  return <Gone here={here} id={id} />
}
