import type { Lesson } from '../lesson.ts';

const F = 'https://fastapi.tiangolo.com';
const M = 'https://modelcontextprotocol.io/docs';

/** Track 1: FDE & Backend/AI. One lesson per day, day 1 first. */
export const FDE: Lesson[] = [
  // Days 1-6: Node.js and TypeScript APIs
  {
    topic: 'REST API design with Express',
    doc: 'https://expressjs.com/en/guide/routing.html',
    video: 'Express.js REST API tutorial',
    summary: [
      'A REST API exposes resources such as leads or orders through URLs, and the HTTP method says what action to take on them.',
      'Good design matters because other teams build on your API, and changing a confusing URL later breaks every client that uses it.',
      'In Express you attach handler functions to a router by method and path, and each handler reads the request and sends one response.',
      'A common mistake is returning HTTP 200 for every result, which hides failures from clients, monitoring tools and retry logic.',
      'A good rule is to use plural nouns for paths, take verbs only from HTTP methods, and send status codes that tell the truth.'
    ],
    task: 'Build an Express router for leads with list, get one, create, update and delete, returning 201 on create and 404 for a missing id.',
    quiz: {
      q: 'Which response should a successful POST that creates a new lead return?',
      options: ['200 OK with an empty response body', '201 Created with the new resource', '204 No Content with a redirect header'],
      answer: 1,
      why: 'HTTP 201 tells the client that a new resource now exists, and returning it saves the client a second request.'
    },
    speak: 'Explain how you design the URLs and status codes for a new REST API, using an API you have built.'
  },
  {
    topic: 'Request validation with Zod',
    doc: 'https://zod.dev/basics',
    video: 'Zod validation Express TypeScript tutorial',
    summary: [
      'Request validation means checking the shape and type of incoming data before any business logic or database query touches it.',
      'It matters because unvalidated input causes crashes deep in the code, bad rows in the database, and security holes.',
      'With Zod you describe a schema once, parse the request body against it, and get either typed data or a list of problems.',
      'A common mistake is trusting TypeScript types alone, because types disappear at runtime and cannot check data from the network.',
      'The rule of thumb is to validate at the edge of the system, reject bad input with HTTP 400, and trust the data afterwards.'
    ],
    task: 'Write a Zod schema for a lead with name, email and company size, and return a 400 with field errors when safeParse fails.',
    quiz: {
      q: 'Why is a TypeScript interface not enough to validate a request body?',
      options: ['Types are erased at build time, so nothing checks real data', 'Interfaces only work for classes, not for plain JSON objects', 'TypeScript checks run too slowly for production traffic'],
      answer: 0,
      why: 'TypeScript types exist only at compile time, so data arriving from the network needs a runtime check such as a Zod schema.'
    },
    speak: 'Explain why validation belongs at the edge of a system.'
  },
  {
    topic: 'Consistent error handling',
    doc: 'https://expressjs.com/en/guide/error-handling.html',
    video: 'Express error handling middleware tutorial',
    summary: [
      'Consistent error handling means every endpoint reports failures in one JSON shape, with a stable code, a human message, and a request id.',
      'It matters because clients write one piece of code to handle all errors, and support can find the matching log line quickly.',
      'In Express, an error middleware with four arguments is registered last, and it turns any error passed along into the right response.',
      'A common mistake is sending stack traces or database messages to the client, which leaks internal details to attackers.',
      'The rule of thumb is that 400 level codes mean the caller must change something, and 500 level codes mean we must fix something.'
    ],
    task: 'Add one error middleware that returns the same JSON error shape for validation errors, missing records and unexpected crashes.',
    quiz: {
      q: 'How does Express know that a middleware function is an error handler?',
      options: ['It is registered through a special app.error method', 'Its function name ends with the word Handler', 'It takes four arguments, starting with the error'],
      answer: 2,
      why: 'Express treats any middleware declared with four arguments (err, req, res, next) as an error handler.'
    },
    speak: 'Explain how you decide what an API error message should say.'
  },
  {
    topic: 'API keys and JWT authentication',
    doc: 'https://jwt.io/introduction',
    video: 'JWT authentication Node.js Express',
    summary: [
      'An API key is a long random secret that identifies a calling system, while a JWT is a signed token that carries claims about a user.',
      'Authentication matters because every later decision, such as who may read which record, depends on knowing the caller for certain.',
      'The server verifies the JWT signature with a secret or public key, then checks the expiry time before trusting any claim inside.',
      'A common mistake is believing a JWT is encrypted, when its payload is only encoded and anyone holding the token can read it.',
      'The rule of thumb is short lived access tokens, API keys stored as hashes, and secrets sent only in headers, never in URLs.'
    ],
    task: 'Protect one Express route with an API-key middleware and another with JWT verification, then test an expired token.',
    quiz: {
      q: 'What stops a client from changing the payload of a JWT, for example the role claim?',
      options: ['The payload is encrypted with the server secret', 'The signature fails to verify if any byte changes', 'The payload is stored only on the server side'],
      answer: 1,
      why: 'The signature is computed over the header and payload, so any change makes verification fail; the payload itself is readable by anyone.'
    },
    speak: 'Explain the difference between authentication and authorization, using JWT and role-based access from your own projects.'
  },
  {
    topic: 'PostgreSQL and transactions from Node',
    doc: 'https://node-postgres.com/features/transactions',
    video: 'node-postgres transactions connection pool',
    summary: [
      'The node postgres library gives you a connection pool, which keeps a few open connections and lends them to queries on demand.',
      'Transactions matter because they make several statements succeed or fail together, so a crash cannot leave half an order saved.',
      'You check out one client from the pool, send begin, run your queries, then commit, or roll back if any step throws an error.',
      'A common mistake is running transaction statements through the pool itself, which may send each statement on a different connection.',
      'The rule of thumb is to always use parameterized queries, release the client in a finally block, and keep transactions short.'
    ],
    task: 'Write a function that inserts a lead and an audit row in one transaction, then force the second insert to fail and prove nothing was saved.',
    quiz: {
      q: 'Why must a transaction use one checked-out client instead of calling pool.query for each statement?',
      options: ['The pool may run each statement on a different connection', 'The pool does not accept the commit statement at all', 'A single client is always faster than the pool'],
      answer: 0,
      why: 'A transaction belongs to one connection, and pool.query can pick a different connection for every call.'
    },
    speak: 'Explain what a database transaction guarantees, using an example from a system you have worked on.'
  },
  {
    topic: 'Testing an API',
    doc: 'https://nodejs.org/api/test.html',
    video: 'Node.js test runner supertest API testing',
    summary: [
      'API tests send real HTTP requests to your application and check the status code, the response body, and the effect on the database.',
      'They matter because they let you change code with confidence and prove to a customer that a bug is truly fixed.',
      'Node has a built in test runner, and the supertest library can call an Express app directly without opening a network port.',
      'A common mistake is testing only the happy path, when most production bugs live in bad input, missing authentication and duplicates.',
      'The rule of thumb when time is short is to test the behaviour customers depend on first, not the internal helper functions.'
    ],
    task: 'Write three tests with node:test and supertest: a successful create, a 400 for bad input and a 401 for a missing key.',
    quiz: {
      q: 'You have one hour to test a webhook endpoint. Which tests give the most value?',
      options: ['Unit tests for every small private helper function', 'Snapshot tests of the generated documentation page', 'Request tests for valid, invalid and duplicate events'],
      answer: 2,
      why: 'Request-level tests cover the behaviour the sender depends on, including the failure cases that cause most production bugs.'
    },
    speak: 'Explain which tests you write first when time is short.'
  },

  // Days 7-10: webhooks, idempotency, retries
  {
    topic: 'Receiving webhooks',
    doc: 'https://docs.stripe.com/webhooks',
    video: 'webhooks explained Node.js Express',
    summary: [
      'A webhook is an HTTP request that another system sends to your URL when an event happens, so you do not need to poll.',
      'Webhooks matter for integration work because payments, CRM updates and email delivery events almost always arrive this way.',
      'The receiver should store the event, return a 200 level response quickly, and do the slow processing afterwards in the background.',
      'A common mistake is doing all the work before responding, so the sender times out and delivers the same event again.',
      'The rule of thumb is to assume every webhook can arrive late, twice, or out of order, and to design for all three.'
    ],
    task: 'Build a POST /webhooks endpoint that saves the raw event to a table, responds 200 within a second and processes it afterwards.',
    quiz: {
      q: 'Why should a webhook receiver respond before it finishes processing the event?',
      options: ['Senders time out and retry, which creates duplicates', 'HTTP does not allow a response after a database write', 'A fast response lets the sender skip signature checks'],
      answer: 0,
      why: 'Most senders wait only a few seconds, treat a slow reply as a failure and send the event again.'
    },
    speak: 'Compare polling with webhooks for keeping two systems in sync, using an integration you have built.'
  },
  {
    topic: 'Verifying webhook signatures',
    doc: 'https://docs.stripe.com/webhooks/signature',
    video: 'verify webhook signature HMAC Node.js',
    summary: [
      'A webhook signature is a keyed hash of the request body, made with a shared secret and sent by the sender in a header.',
      'It matters because your webhook URL is public, so without verification anyone on the internet can send you fake events.',
      'You compute the same HMAC over the exact raw bytes you received and compare it with the header using a constant time comparison.',
      'A common mistake is hashing the parsed JSON after the framework has changed it, which makes valid signatures fail.',
      'The rule of thumb is to verify first, reject failures with HTTP 400, and check the timestamp to stop replay attacks.'
    ],
    task: 'Verify an HMAC SHA-256 signature over the raw body with crypto.timingSafeEqual and reject a request whose body was changed.',
    quiz: {
      q: 'Why must the signature be checked against the raw request body and not the parsed JSON?',
      options: ['The raw body is smaller and much faster to hash', 'Parsing and re-serialising JSON can change the bytes', 'The parsed body is hidden from Express middleware'],
      answer: 1,
      why: 'The sender signed exact bytes, and re-serialised JSON can differ in spacing or key order, so the hash no longer matches.'
    },
    speak: 'Explain how you confirm a webhook really came from the sender.'
  },
  {
    topic: 'Idempotency keys',
    doc: 'https://docs.stripe.com/api/idempotent_requests',
    video: 'idempotency keys API design explained',
    summary: [
      'An operation is idempotent when running it twice has the same effect as running it once, such as setting a status to paid.',
      'It matters because networks fail after the work is done but before the reply arrives, so clients and senders must retry.',
      'The client sends a unique key with the request, and the server stores it with the result and returns that result for repeats.',
      'A common mistake is checking for the key and then inserting in two separate steps, which lets two parallel requests both pass.',
      'The rule of thumb is to let a unique constraint in the database decide, because only the database sees every request.'
    ],
    task: 'Store event ids under a unique constraint and replay the same event twice, proving the side effect happens once.',
    quiz: {
      q: 'Two copies of the same webhook arrive at the same moment on two servers. What reliably stops double processing?',
      options: ['An in-memory set of seen ids inside each server', 'A select query that runs before every insert', 'A unique constraint on the event id column'],
      answer: 2,
      why: 'Only the database sees both requests, and a unique constraint makes one insert win and the other fail atomically.'
    },
    speak: 'Explain idempotency to a founder using a double payment as the example.'
  },
  {
    topic: 'Retry queues, backoff and dead letters',
    doc: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html',
    video: 'exponential backoff retry dead letter queue',
    summary: [
      'A retry queue holds failed jobs and runs them again later, instead of losing them or blocking new work behind them.',
      'It matters because most failures in integrations are temporary, such as a timeout or a rate limit from another service.',
      'Exponential backoff doubles the wait after each failure, and adding random jitter stops many jobs from retrying at the same moment.',
      'A common mistake is retrying forever, or retrying errors that can never succeed, such as a validation failure.',
      'The rule of thumb is a maximum number of attempts, then a dead letter queue that a person can inspect and replay.'
    ],
    task: 'Add retries with exponential backoff and a dead-letter table to your webhook service, then replay one dead job by hand.',
    quiz: {
      q: 'Which failure should a worker NOT retry automatically?',
      options: ['HTTP 503 from a service that is restarting', 'HTTP 422 because a required field is missing', 'HTTP 429 because a rate limit was reached'],
      answer: 1,
      why: 'A validation error gives the same result every time, so retrying wastes work; the job should go to the dead-letter queue.'
    },
    speak: 'Explain what happens to a job that fails five times in a system you have worked on.'
  },

  // Days 11-14: Python and FastAPI
  {
    topic: 'FastAPI first steps',
    doc: `${F}/tutorial/first-steps/`,
    video: 'FastAPI tutorial for beginners',
    summary: [
      'FastAPI is a Python web framework that uses type hints to validate input and to generate interactive API documentation automatically.',
      'It matters because many AI teams work in Python, so a backend engineer who can ship a FastAPI service is useful on day one.',
      'You create an app object, decorate a function with the HTTP method and path, and return a dictionary that becomes JSON.',
      'A common mistake for Express developers is forgetting that the server is separate, so you run the app with a tool like Uvicorn.',
      'The rule of thumb is to add type hints everywhere, because FastAPI turns them into validation, documentation and editor help for free.'
    ],
    task: 'Build GET /health and POST /echo and test both from the generated docs page.',
    quiz: {
      q: 'Where does the interactive documentation page in FastAPI come from?',
      options: ['Comments written above each route function', 'A separate YAML file that you maintain by hand', 'An OpenAPI schema built from your type hints'],
      answer: 2,
      why: 'FastAPI builds an OpenAPI schema from routes, type hints and models, and the docs page is rendered from that schema.'
    },
    speak: 'Compare Express and FastAPI as you would to a teammate who knows only Node.js.'
  },
  {
    topic: 'Request bodies with Pydantic',
    doc: `${F}/tutorial/body/`,
    video: 'FastAPI Pydantic models request body',
    summary: [
      'Pydantic is the Python library that FastAPI uses to describe data as classes with typed fields and to validate input against them.',
      'It matters because the same model validates the request, documents the API, and gives your editor the correct types.',
      'You declare a class that inherits from BaseModel, use it as a function parameter, and FastAPI parses the JSON body into it.',
      'A common mistake is reusing one model for input, database and output, which can leak private fields such as password hashes.',
      'The rule of thumb is separate models for what comes in and what goes out, and remember FastAPI answers bad input with HTTP 422.'
    ],
    task: 'Model a lead with Pydantic and return a clear error for a bad email.',
    quiz: {
      q: 'What does FastAPI return by default when a request body fails Pydantic validation?',
      options: ['HTTP 422 with a list of the invalid fields', 'HTTP 400 with a plain text error message', 'HTTP 500 with the Python stack trace'],
      answer: 0,
      why: 'FastAPI responds with 422 and a JSON list that names each invalid field and the reason.'
    },
    speak: 'Explain how Pydantic in Python compares with Zod in TypeScript.'
  },
  {
    topic: 'Dependencies and auth in FastAPI',
    doc: `${F}/tutorial/dependencies/`,
    video: 'FastAPI dependency injection authentication',
    summary: [
      'A dependency in FastAPI is a function that the framework runs before your route, and whose result is passed in as a parameter.',
      'It matters because shared needs like database sessions, the current user and API key checks are written once and reused everywhere.',
      'You declare it with Depends, and FastAPI resolves the whole chain, including dependencies that have their own dependencies.',
      'A common mistake is copying the authentication check into each route, so one new route ships without it and becomes a security hole.',
      'The rule of thumb is to attach authentication to the whole router, so protected is the default and public routes are the exception.'
    ],
    task: 'Protect one route with an API-key dependency.',
    quiz: {
      q: 'What is the main benefit of an auth dependency over an auth check written inside each route?',
      options: ['It makes requests faster by caching user tokens', 'One tested check is reused and cannot be forgotten', 'It removes the need for HTTPS in production'],
      answer: 1,
      why: 'A dependency applied at router level protects every route by default, so a new route cannot ship without the check.'
    },
    speak: 'Explain dependency injection using a real example from your own code.'
  },
  {
    topic: 'Background tasks and async',
    doc: `${F}/tutorial/background-tasks/`,
    video: 'FastAPI async await background tasks',
    summary: [
      'Async code lets one Python process handle many requests by pausing a function while it waits for the network or the database.',
      'It matters because a single blocking call inside an async function freezes the event loop and delays every other request.',
      'FastAPI runs async functions on the event loop, runs normal functions in a thread pool, and runs background tasks after the response is sent.',
      'A common mistake is calling a slow synchronous library inside an async route and then wondering why the whole server stalls.',
      'The rule of thumb is that background tasks suit small jobs you can afford to lose, and important jobs need a durable queue.'
    ],
    task: 'Make one slow endpoint block the event loop, measure it with two parallel requests, then fix it.',
    quiz: {
      q: 'When is a FastAPI background task NOT enough for a job?',
      options: ['When the job takes longer than one second', 'When the route function is declared as async', 'When the job must survive a server restart'],
      answer: 2,
      why: 'Background tasks live in process memory, so a crash or deploy loses them; durable work needs a queue with retries.'
    },
    speak: 'Explain when a background task is enough and when you need a real queue.'
  },

  // Days 15-18: LLM features
  {
    topic: 'LLM structured JSON output',
    doc: 'https://platform.openai.com/docs/guides/structured-outputs',
    video: 'LLM structured outputs JSON schema',
    summary: [
      'Structured output means asking a language model to answer in JSON that matches a schema, so a program can use the answer.',
      'It matters because real products feed model answers into code, databases and other APIs, which cannot read free text.',
      'Modern model APIs accept a JSON schema and constrain the model, so the reply always parses and has the required fields.',
      'A common mistake is thinking valid JSON means correct content, when the model can still invent a value that fits the schema.',
      'The rule of thumb is small flat schemas, clear field descriptions, and an explicit unknown option so the model does not have to guess.'
    ],
    task: 'Extract name, company and intent from ten messy emails as JSON.',
    quiz: {
      q: 'What does schema-constrained structured output actually guarantee?',
      options: ['The reply parses and matches the schema', 'The extracted values are always correct', 'The reply uses fewer tokens than text'],
      answer: 0,
      why: 'The constraint controls the shape of the reply only; the content can still be wrong and must be checked.'
    },
    speak: 'Explain why asking a model for JSON is not the same as getting valid JSON.'
  },
  {
    topic: 'Validating and repairing model output',
    doc: 'https://ai.google.dev/gemini-api/docs/structured-output',
    video: 'validate LLM output retry Pydantic',
    summary: [
      'Validating model output means checking it with a schema and business rules before your code acts on it, like any untrusted input.',
      'It matters because a model can return a wrong type, a missing field, or a value that is not in your allowed list.',
      'A common pattern is to validate, and on failure send the error back to the model once and ask for a corrected answer.',
      'A common mistake is retrying without a limit, which burns money and time while the user waits for an answer that never comes.',
      'The rule of thumb is one repair attempt, then a safe fallback such as a default value or a human review queue.'
    ],
    task: 'Validate the output, retry once with the error, then fall back safely.',
    quiz: {
      q: 'The model returns a category that is not in your allowed list. What is the best handling?',
      options: ['Save it anyway and correct it in a later report', 'Retry in a loop until the category becomes valid', 'Retry once with the error, then use a safe fallback'],
      answer: 2,
      why: 'One guided retry fixes most errors, and a bounded fallback keeps cost, latency and data quality under control.'
    },
    speak: 'Explain how you make an AI feature fail gracefully.'
  },
  {
    topic: 'Measuring an LLM feature with eval sets',
    doc: 'https://platform.openai.com/docs/guides/evals',
    video: 'LLM evals tutorial for beginners',
    summary: [
      'An eval set is a fixed list of example inputs with expected results, used to score a model feature the same way every time.',
      'It matters because model output varies, so without numbers you cannot tell whether a prompt change made things better or worse.',
      'You run every case through the feature, grade each answer with code, a rubric or a second model, and track the pass rate.',
      'A common mistake is testing a new prompt on three favourite examples and shipping it because they looked good.',
      'The rule of thumb is to start with twenty real cases, include the hard ones, and add every production failure to the set.'
    ],
    task: 'Create a 20-case test set for the pitch generator in this app and score it.',
    quiz: {
      q: 'How do you know a prompt change is safe to ship?',
      options: ['The new output reads better on a few samples', 'The pass rate on a fixed eval set did not drop', 'The model provider accepted the prompt as valid'],
      answer: 1,
      why: 'Only a repeatable score on the same cases shows whether the change improved the feature or caused a regression.'
    },
    speak: 'Explain how you would catch an AI feature getting worse after a prompt change.'
  },
  {
    topic: 'Controlling LLM cost and latency',
    doc: 'https://platform.openai.com/docs/guides/latency-optimization',
    video: 'reduce LLM cost and latency',
    summary: [
      'Model cost is counted in tokens for input and output, and response time grows mostly with the number of output tokens generated.',
      'It matters because a feature that is correct but slow or expensive will be switched off by the customer.',
      'The main tools are a smaller model for easy steps, shorter prompts and outputs, caching repeated prompt prefixes, and streaming the reply.',
      'A common mistake is optimising by feeling, without logging tokens and time for each call to find where the money goes.',
      'The rule of thumb is to measure first, use the smallest model that passes your eval set, and set a timeout on every call.'
    ],
    task: 'Log tokens and time per call, then cut one of them by a third.',
    quiz: {
      q: 'Which change usually reduces the response time of a model call the most?',
      options: ['Asking the model to generate fewer output tokens', 'Moving the instructions to the end of the prompt', 'Adding more examples to the system instructions'],
      answer: 0,
      why: 'Output tokens are generated one at a time, so shorter outputs cut latency more than almost any other change.'
    },
    speak: 'Explain three ways to make an AI workflow cheaper without making it worse.'
  },

  // Days 19-23: Model Context Protocol
  {
    topic: 'What MCP is and why it exists',
    doc: `${M}/getting-started/intro`,
    video: 'Model Context Protocol explained',
    summary: [
      'The Model Context Protocol is an open standard that lets AI applications connect to outside tools and data in one common way.',
      'It matters because without a standard, every application needs a custom integration for every tool, which does not scale.',
      'A server describes the tools it offers, and the AI application lists them, lets the model choose one, and runs the call.',
      'A common mistake is thinking the model talks to the server directly, when the host application always sits between them.',
      'A good line for interviews is that MCP does for AI tools what USB did for devices, one plug for many products.'
    ],
    task: 'Write down three tools a CRM MCP server should expose, with inputs and outputs.',
    quiz: {
      q: 'What problem does the Model Context Protocol solve?',
      options: ['It makes models answer faster by caching replies', 'It trains models on private company data', 'It standardises how apps connect models to tools'],
      answer: 2,
      why: 'MCP is a common protocol, so one server works with any compatible AI application instead of needing custom glue for each.'
    },
    speak: 'Explain the Model Context Protocol to a non-technical founder.'
  },
  {
    topic: 'MCP architecture: host, client, server',
    doc: `${M}/learn/architecture`,
    video: 'MCP architecture host client server',
    summary: [
      'MCP has three roles: the host is the AI application, the client lives inside the host, and the server offers tools and data.',
      'This matters because each client keeps a one to one connection with one server, which keeps servers isolated from each other.',
      'Messages use JSON RPC, sent over standard input and output for local servers, or over HTTP for remote servers.',
      'A common mistake is confusing the client with the model, when the client is only the connector code inside the host.',
      'The rule of thumb is that every connection starts with an initialize handshake, where both sides agree on version and capabilities.'
    ],
    task: 'Draw the host, client and server and label who calls whom.',
    quiz: {
      q: 'Which transport does a local MCP server use when the host starts it as a subprocess?',
      options: ['Streamable HTTP with server-sent events', 'Standard input and output of the process', 'A WebSocket opened by the language model'],
      answer: 1,
      why: 'Local servers use the stdio transport, exchanging JSON-RPC messages over the standard streams of the subprocess.'
    },
    speak: 'Compare an MCP server with a normal REST API.'
  },
  {
    topic: 'Build an MCP server',
    doc: `${M}/develop/build-server`,
    video: 'build MCP server TypeScript tutorial',
    summary: [
      'An MCP server is a small program that registers tools with a name, a description and an input schema, then waits for calls.',
      'Building one matters because it is the fastest way to let an AI assistant use an internal company system safely.',
      'With the official SDK you create a server, register each tool with a handler function, and connect it to a transport.',
      'A common mistake with local servers is printing logs to standard output, which corrupts the protocol messages, so write logs to standard error.',
      'The rule of thumb is to return errors as readable text results, so the model can understand the problem and try again.'
    ],
    task: 'Build a server with one tool that audits SPF and DMARC for a domain.',
    quiz: {
      q: 'Why must a stdio MCP server never write its logs with console.log?',
      options: ['Standard output carries the protocol messages', 'Logging is switched off by the official SDK', 'The host reads log lines as tool descriptions'],
      answer: 0,
      why: 'On the stdio transport, standard output is the message channel, so extra text breaks JSON-RPC parsing; logs belong on standard error.'
    },
    speak: 'Describe your MCP server out loud: what the tool does, its inputs, and what it returns.'
  },
  {
    topic: 'MCP tools vs resources vs prompts',
    doc: `${M}/learn/server-concepts`,
    video: 'MCP tools resources prompts explained',
    summary: [
      'MCP servers offer three things: tools that perform actions, resources that provide data to read, and prompts that are reusable templates.',
      'The difference matters because each has a different controller: the model picks tools, the application picks resources, and the user picks prompts.',
      'Each tool has an input schema, and the model reads the tool name and description to decide when and how to call it.',
      'A common mistake is writing a vague description, so the model calls the tool at the wrong time or with wrong arguments.',
      'The rule of thumb is few tools with clear names, each doing one job, with descriptions that say when not to use them.'
    ],
    task: 'Add one resource to your server and say why it is not a tool.',
    quiz: {
      q: 'Which MCP primitive does the model itself decide to use during a conversation?',
      options: ['Resources, which are attached as context', 'Prompts, which the user selects by name', 'Tools, which perform actions when called'],
      answer: 2,
      why: 'Tools are model-controlled, resources are application-controlled, and prompts are user-controlled.'
    },
    speak: 'Explain how you write a tool description a model will use correctly.'
  },
  {
    topic: 'MCP Inspector, security and prompt injection',
    doc: `${M}/tools/inspector`,
    video: 'MCP Inspector debugging prompt injection security',
    summary: [
      'The MCP Inspector is a developer tool that connects to your server and lets you list and call its tools by hand.',
      'It matters because you can prove the server works alone before blaming the model or the host application.',
      'Prompt injection happens when text from a web page, email or tool result contains instructions that the model follows as if the user wrote them.',
      'A common mistake is giving a server broad permissions, so one injected instruction can read private data and send it out.',
      'The rule of thumb is least privilege, treat all tool output as untrusted data, and ask a person before any destructive action.'
    ],
    task: 'Call your tool from the Inspector with one good and two bad inputs, then list what your server can reach and remove one permission.',
    quiz: {
      q: 'What is the most reliable way to limit the damage of a prompt injection?',
      options: ['Tell the model to ignore all harmful instructions', 'Limit tool permissions and confirm risky actions', 'Use a larger model that cannot be tricked'],
      answer: 1,
      why: 'Instructions and bigger models can still be fooled, so the real defence is that the tools cannot do much harm without approval.'
    },
    speak: 'Explain prompt injection and one concrete defence against it.'
  },

  // Days 24-25: Docker
  {
    topic: 'Containerising a service with Docker',
    doc: 'https://docs.docker.com/get-started/docker-concepts/building-images/writing-a-dockerfile/',
    video: 'Dockerfile Node.js app tutorial',
    summary: [
      'A Docker image packages your application with its runtime and dependencies, and a container is one running copy of that image.',
      'It matters because the same image runs on your laptop, in testing and on a customer server, which removes most environment surprises.',
      'A Dockerfile lists the steps to build the image, and each step creates a cached layer that is reused when nothing changed.',
      'A common mistake is copying all source code before installing dependencies, so every small code change reinstalls every package.',
      'The rule of thumb is a small base image, a non root user, one process per container, and no secrets baked into the image.'
    ],
    task: 'Write a Dockerfile for your webhook service that copies the package files, installs dependencies, then copies the code, and run it locally.',
    quiz: {
      q: 'Why copy package.json and install dependencies before copying the rest of the source code?',
      options: ['The dependency layer stays cached between builds', 'Docker cannot install packages after a full copy', 'It makes the container run as a non-root user'],
      answer: 0,
      why: 'Layers are rebuilt only when their inputs change, so code edits no longer invalidate the slow install layer.'
    },
    speak: 'Explain how you would ship a service into a customer environment you do not control.'
  },
  {
    topic: 'Config, env vars and Docker Compose',
    doc: 'https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/',
    video: 'Docker Compose environment variables tutorial',
    summary: [
      'Configuration is everything that changes between environments, such as database addresses, API keys and feature switches.',
      'Keeping it outside the image matters because one tested image can then run in development, staging and production unchanged.',
      'Docker Compose describes several containers in one file, such as an API and a database, and starts them together with one command.',
      'A common mistake is committing the environment file with real secrets to Git, where they stay in the history forever.',
      'The rule of thumb is to read configuration from environment variables, validate it at startup, and fail fast when something is missing.'
    ],
    task: 'Write a compose file that runs your service with Postgres, passes settings through an env file and fails at startup if DATABASE_URL is missing.',
    quiz: {
      q: 'Where should the database password for a container come from?',
      options: ['A constant in the application source code', 'An ENV line written inside the Dockerfile', 'An environment variable injected at run time'],
      answer: 2,
      why: 'Run-time injection keeps the secret out of the image and the repository, and lets each environment use its own value.'
    },
    speak: 'Explain how you keep secrets and settings out of your code, using a project you have deployed.'
  },

  // Days 26-28: production debugging
  {
    topic: 'Effective troubleshooting',
    doc: 'https://sre.google/sre-book/effective-troubleshooting/',
    video: 'debugging production issues systematically',
    summary: [
      'Troubleshooting is a method: observe the symptom, form a theory about the cause, test it, and repeat until the evidence agrees.',
      'It matters for a forward deployed engineer because you often debug systems you did not build, in front of the customer.',
      'Start by asking what changed recently, then split the system in half to find which side the fault is on.',
      'A common mistake is changing several things at once, so you never learn which change fixed or worsened the problem.',
      'The rule of thumb is to stop the damage first, for example by rolling back, and to look for the root cause afterwards.'
    ],
    task: 'Pick a real bug you fixed and write its symptom, three theories, the test for each and the evidence that settled it.',
    quiz: {
      q: 'Production started failing ten minutes after a deploy. What is the best first action?',
      options: ['Read all the new code to find the root cause', 'Roll back the deploy, then investigate the cause', 'Add more servers to absorb the failing traffic'],
      answer: 1,
      why: 'Restoring service comes first; the rollback also confirms or rules out the deploy as the cause.'
    },
    speak: 'Walk through how you debug a system you did not build.'
  },
  {
    topic: 'Reading logs and writing a runbook',
    doc: 'https://sre.google/workbook/on-call/',
    video: 'structured logging and runbooks explained',
    summary: [
      'Logs are the timestamped record of what a system did, and a runbook is a written list of steps for handling a known problem.',
      'They matter because at night, under stress, nobody thinks clearly, and a good runbook lets any engineer fix the issue.',
      'Structured logs written as JSON with a request id let you follow one request across services and filter by any field.',
      'A common mistake is logging too little about errors and too much noise, or writing passwords and personal data into logs.',
      'The rule of thumb is that every alert links to a runbook that says what it means, how to check, and how to fix.'
    ],
    task: 'Write a one-page runbook for the alert "webhooks stopped arriving", with checks, likely causes and fixes.',
    quiz: {
      q: 'What makes it possible to trace one request across several services in the logs?',
      options: ['A request id included in every log line', 'A debug log level set on every service', 'A separate log file for each endpoint'],
      answer: 0,
      why: 'A shared request or correlation id lets you filter all services for the lines that belong to one request.'
    },
    speak: 'Tell the story of a delivery or server-log problem you investigated: symptom, evidence, fix.'
  },
  {
    topic: 'Writing a blameless post-mortem',
    doc: 'https://sre.google/sre-book/postmortem-culture/',
    video: 'blameless postmortem incident review',
    summary: [
      'A post-mortem is a written review of an incident that records what happened, the impact, the causes, and the follow up actions.',
      'Blameless matters because people who fear punishment hide details, and hidden details mean the same failure returns.',
      'A good one has a timeline, the customer impact in numbers, the root causes, what went well, and action items.',
      'A common mistake is ending with human error as the cause, instead of asking why the system allowed that error.',
      'The rule of thumb is that every action item has one owner and a due date, or it will never be done.'
    ],
    task: 'Write a blameless post-mortem for a real bug you have fixed.',
    quiz: {
      q: 'An engineer ran a wrong command and deleted data. What would a blameless post-mortem name as the cause?',
      options: ['The engineer was careless and needs retraining', 'The incident was bad luck and cannot happen again', 'The tool allowed deletion without a safety check'],
      answer: 2,
      why: 'Blameless reviews look for the system gap that made the mistake possible, because that is what can be fixed.'
    },
    speak: 'Tell a story about a mistake you made and what changed afterwards.'
  },

  // Days 29-30: customer work and interview
  {
    topic: 'Discovery call and one-week sprint proposal',
    doc: 'https://www.ycombinator.com/library/Iq-how-to-talk-to-users',
    video: 'customer discovery call questions',
    summary: [
      'A discovery call is a conversation where you learn the problem, the current process, and how the customer will measure success, before proposing anything.',
      'It matters because building the wrong thing well is the most expensive mistake in customer work.',
      'Ask what they did the last time the problem happened, because past behaviour is more honest than opinions about the future.',
      'A common mistake is pitching your solution in the first minutes, instead of listening for most of the call.',
      'The rule of thumb for a one week sprint is one clear deliverable, a written list of what is excluded, and one success measure.'
    ],
    task: 'Write ten discovery questions, then a one-page proposal with scope, deliverables, exclusions and a success measure.',
    quiz: {
      q: 'Which discovery question gives the most reliable information?',
      options: ['How did you handle this the last time it happened?', 'Would you use a tool that automated all of this?', 'How much would you pay for a perfect solution?'],
      answer: 0,
      why: 'Questions about real past behaviour produce facts, while hypothetical questions produce polite guesses.'
    },
    speak: 'Role-play the first minute of a customer discovery call, then explain your one-week paid sprint offer.'
  },
  {
    topic: 'Mock interview: forward deployed engineer',
    doc: 'https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html',
    video: 'forward deployed engineer interview preparation',
    summary: [
      'A forward deployed engineer works directly with customers to turn a product into a working solution inside their own systems.',
      'Interviewers look for three things: solid engineering, clear communication with non technical people, and good judgment when requirements are unclear.',
      'For design questions, restate the problem, ask clarifying questions, sketch the simplest working design, then discuss failures and trade offs.',
      'A common mistake is jumping into a solution silently, when the interviewer mainly wants to hear how you think.',
      'The rule of thumb for behaviour questions is situation, task, action, result, with a real number in the result when you have one.'
    ],
    task: 'Design an integration that syncs a CRM with an AI agent, on one page, covering auth, webhooks, idempotency, retries and monitoring.',
    quiz: {
      q: 'The interviewer says only: connect our CRM to an AI agent. What is the best first move?',
      options: ['Start drawing the full architecture right away', 'Ask who uses it and what success looks like', 'List every technology you have worked with'],
      answer: 1,
      why: 'Clarifying users, goals and constraints first shows the customer-facing judgment the role is hired for.'
    },
    speak: 'Answer: tell me about a time requirements were unclear.'
  }
];
