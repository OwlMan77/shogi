import data from '../assets/engine/suisho-petite.kp.nnue?inline'
import { readNetwork } from './network'

/** The bytes of the engine's network, for tests: `?inline` hands the file over as a data address, which works without a server. */
export const bytes = () => Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer
export const net = readNetwork(bytes())
