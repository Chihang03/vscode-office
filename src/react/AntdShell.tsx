import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import { antThemeConfig } from './antThemeConfig.ts';

export default function AntdShell({ children }: { children: ReactNode }) {
    return (
        <ConfigProvider
            componentSize='small'
            theme={antThemeConfig}
        >
            {children}
        </ConfigProvider>
    );
}
