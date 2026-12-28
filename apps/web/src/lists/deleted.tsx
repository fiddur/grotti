import { useLocation } from 'preact-iso'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { dayOf } from '../dates.ts'
import { Button, Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Card, Loaded, Page } from '../page.tsx'
import { useAnswer, useDoing } from '../use.ts'

const KEPT_DAYS = 30

const lastDay = (deleted_at: string): string =>
  new Date(Date.parse(deleted_at) + KEPT_DAYS * 24 * 60 * 60 * 1000).toISOString()

export const DeletedLists = ({ here }: { here: Here }) => {
  const { say, lang, live } = here
  const { route } = useLocation()
  const asked = useAnswer(() => call('list_lists', { deleted: true }))
  const doing = useDoing(say)
  const bringBack = async (list_id: string) => {
    await call('restore_list', { list_id })
    await live.catchUp()
    route(`/lists/${list_id}`)
  }

  return (
    <Page title={say('deleted_lists')} text={say('deleted_lists_text')}>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      <Loaded asked={asked} say={say}>
        {({ lists }) =>
          lists.length === 0 ? (
            <p>{say('no_deleted_lists')}</p>
          ) : (
            <Card>
              <ul class="rows">
                {lists.map(({ id, name, deleted_at }) => (
                  <li key={id}>
                    <Icon name="lists" />
                    <span class="grow">
                      <strong>{name}</strong>
                      {deleted_at === null ? null : (
                        <small>
                          {say('deleted_on', {
                            date: dayOf(deleted_at, lang),
                            until: dayOf(lastDay(deleted_at), lang),
                          })}
                        </small>
                      )}
                    </span>
                    <Button busy={doing.busy} onClick={() => void doing.run(() => bringBack(id))}>
                      {say('bring_back')}
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )
        }
      </Loaded>
      <p>
        <a href="/">{say('back_to_lists')}</a>
      </p>
    </Page>
  )
}
