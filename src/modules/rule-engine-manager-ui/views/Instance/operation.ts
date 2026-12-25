import { onlyMessage } from '@jetlinks-web/utils'
import { control, getOperation, type Action, type FlowRow } from '../../api/instance'

export async function runControl(
  row: FlowRow, action: Action, t: (key: string) => string, target?: number
) {
  const response = await control(row, action, target)
  if (response.status !== 200 || !response.result) return
  let operation = response.result
  for (let attempt = 0; operation.phase === 'pending' && attempt < 40; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 1000))
    const check = await getOperation(row.id, operation.id)
    if (check.status !== 200 || !check.result) return
    operation = check.result
  }
  if (operation.phase === 'done') onlyMessage(t('Instance.index.020452-11'))
  else if (operation.phase === 'pending') onlyMessage(t('Visual.busy'), 'warning')
  else onlyMessage(operation.message || t('Instance.index.020452-12'), 'error')
}
