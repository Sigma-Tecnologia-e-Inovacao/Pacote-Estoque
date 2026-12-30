import * as React from 'react'

export interface TabItem { id: string; label: string }

/** Abas com lazy mount: o painel so monta na primeira ativacao. */
export interface TabsProps {
  tabs: TabItem[]
  defaultTab?: string
  onTabChange?: (tabId: string) => void
  renderPanel: (tabId: string, isActive: boolean) => React.ReactNode
  ariaLabel?: string
}
export declare function Tabs(props: TabsProps): JSX.Element
