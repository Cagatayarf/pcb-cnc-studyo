import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/source-serif-4/opsz.css'
import './stil.css'
import { baslat } from './arayuz/uygulama'
baslat()
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => { /* internetsiz açılmaz, program yine çalışır */ })
