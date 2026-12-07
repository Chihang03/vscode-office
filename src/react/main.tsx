import './polyfills/buffer';
import ReactDOM from 'react-dom/client';
import './util/vscode.js';
import { getConfigs } from './util/vscodeConfig.ts';
import { initI18n, $t } from './i18n/i18nConfig.ts';
import './main.css'
import { lazy, Suspense, type ReactNode } from 'react';

const AntdShell = lazy(() => import('./AntdShell.tsx'))
const GitHistory = lazy(() => import('./view/gitHistory/GitHistory.tsx'))
const Zip = lazy(() => import('./view/compress/Zip.tsx'))
const Excel = lazy(() => import('./view/excel/Excel.tsx'))
const Image = lazy(() => import('./view/image/Image.tsx'))
const AudioViewer = lazy(() => import('./view/audio/AudioViewer.tsx'))
const SvgViewer = lazy(() => import('./view/svg/SvgViewer.tsx'))
const Word = lazy(() => import('./view/word/Word.tsx'))
const PowerPoint = lazy(() => import('./view/powerpoint/PowerPoint.tsx'))
const FontViewer = lazy(() => import('./view/fontViewer/FontViewer.tsx'))
const Epub = lazy(() => import('./view/epub/Epub.tsx'))
const IcnsViewer = lazy(() => import('./view/icns/IcnsViewer.tsx'))
const PsdViewer = lazy(() => import('./view/psd/PsdViewer.tsx'))
const XmindViewer = lazy(() => import('./view/xmind/XmindViewer.tsx'))
const Parquet = lazy(() => import('./view/parquet/Parquet.tsx'))
const WebUnsupported = lazy(() => import('./view/WebUnsupported.tsx'))

document.getElementById('_defaultStyles')?.parentNode?.removeChild(document.getElementById('_defaultStyles'))
const configs = getConfigs();
initI18n(configs?.language);

const withAntd = (node: ReactNode) => <AntdShell>{node}</AntdShell>;

export default function App() {
  const route = configs?.route
  switch (route) {
    case 'audio':
      return <AudioViewer />
    case 'image':
      return <Image />
    case 'svg':
      return withAntd(<SvgViewer />)
    case 'excel':
      return withAntd(<Excel />)
    case 'zip':
      return withAntd(<Zip />)
    case 'word':
      return withAntd(<Word />)
    case 'ppt':
      return withAntd(<PowerPoint />)
    case 'font':
      return withAntd(<FontViewer />)
    case 'epub':
      return withAntd(<Epub />)
    case 'icns':
      return withAntd(<IcnsViewer />)
    case 'psd':
      return withAntd(<PsdViewer />)
    case 'xmind':
      return withAntd(<XmindViewer />)
    case 'parquet':
      return withAntd(<Parquet />)
    case 'gitHistory':
      return withAntd(<GitHistory />)
    case 'webUnsupported':
      return <WebUnsupported />
    default:
      return <>{$t('common.officeViewer')}</>
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <Suspense fallback={null}>
    <App />
  </Suspense>
)
