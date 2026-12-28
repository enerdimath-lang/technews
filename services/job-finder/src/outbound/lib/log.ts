// @ts-ignore: untyped CommonJS
import logger from '../../utils/logger.js';
type Fn = (obj: object | string, msg?: string) => void;
export default logger as { info: Fn; warn: Fn; error: Fn };
