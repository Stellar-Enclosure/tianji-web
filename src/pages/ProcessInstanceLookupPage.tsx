import {useEmbeddedWorkbench} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Card, Form, Input, Typography} from 'antd'
import {useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {isProcessInstanceId} from '../api/processWorkerFailures'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const PAGE = 'tianji.page.processInstances'

const I18N = {
  'zh-CN': {
    title: '流程实例查找',
    subtitle: '输入已知实例标识，查看当前身份可访问的流程运行。',
    denied: '当前身份不能查找流程实例。',
    cardTitle: '查询流程实例',
    fieldLabel: '流程实例标识',
    invalidId: '请输入有效的流程实例标识。',
    submit: '查询实例',
  },
  'en-US': {
    title: 'Process Instance Lookup',
    subtitle: '',
    denied: 'Current identity cannot look up process instances.',
    cardTitle: 'Look Up Process Instance',
    fieldLabel: 'Process Instance ID',
    invalidId: 'Please enter a valid process instance ID.',
    submit: 'Look Up Instance',
  },
} as const satisfies BilingualDictionary

type LookupForm = {instanceId: string}

export default function ProcessInstanceLookupPage() {
  const {embedded} = useEmbeddedWorkbench()
  const {status, authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('processInstances', I18N)
  const navigate = useNavigate()
  const [form] = Form.useForm<LookupForm>()
  const [fieldError, setFieldError] = useState<string>()

  if (status !== 'ready' || !authorization || !allows(PAGE)) {
    return <Alert type="warning" showIcon title={t('denied')} />
  }

  const invalidId = t('invalidId')

  const submit = ({instanceId}: LookupForm) => {
    if (!allows(PAGE)) return
    if (!isProcessInstanceId(instanceId)) {
      setFieldError(invalidId)
      form.setFields([{name: 'instanceId', errors: [invalidId]}])
      form.focusField('instanceId')
      return
    }
    setFieldError(undefined)
    navigate('/process-instances/' + encodeURIComponent(instanceId))
  }

  return <section aria-labelledby={embedded ? undefined : 'process-instance-lookup-title'} aria-label={embedded ? t('title') : undefined} className="page-stack">
    {!embedded && (
      <div className="page-heading">
        <div>
          <Typography.Title id="process-instance-lookup-title" level={2}>{t('title')}</Typography.Title>
          {t('subtitle') && <Typography.Text type="secondary">{t('subtitle')}</Typography.Text>}
        </div>
      </div>
    )}
    <Card variant="borderless" className="surface-card" title={t('cardTitle')}>
      <Form form={form} layout="vertical" initialValues={{instanceId: ''}}
        onValuesChange={() => {
          setFieldError(undefined)
          form.setFields([{name: 'instanceId', errors: []}])
        }}
        onFinish={values => submit(values)}
        onFinishFailed={() => form.focusField('instanceId')}>
        <Form.Item name="instanceId" label={t('fieldLabel')} validateTrigger="onSubmit"
          validateStatus={fieldError ? 'error' : undefined}
          help={fieldError}
          rules={[{validator: (_rule, value: unknown) => isProcessInstanceId(value)
            ? Promise.resolve() : Promise.reject(new Error(invalidId))}]}>
          <Input autoComplete="off" maxLength={255} />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit">{t('submit')}</Button>
        </Form.Item>
      </Form>
    </Card>
  </section>
}
