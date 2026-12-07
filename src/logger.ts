import pino from 'pino';

const env = process.env.NODE_ENV;

// Єдиний логер для всього застосунку: імпортуйте його звідси.
const logger = pino({
  level: env === 'test' ? 'silent' : 'info',
  // токени не повинні потрапляти в логи
  redact: ['req.headers.authorization', 'req.headers.cookie'],
  // pino-pretty - для розробки; у production і в тестах логи лишаються JSON / вимкнені
  ...(env === 'production' || env === 'test'
    ? {}
    : { transport: { target: 'pino-pretty' } }),
});

export default logger;
