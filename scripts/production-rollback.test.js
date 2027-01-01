// Runs the real deploy() and rollback() against simulated AWS replies.
jest.mock("child_process", () => ({
  ...jest.requireActual("child_process"),
  execFileSync: jest.fn(),
  spawnSync: jest.fn()
}));

// Writes stay in memory; build and release paths never touch the disk.
jest.mock("fs", () => {
  const actual = jest.requireActual("fs");
  const files = new Map();
  return {
    ...actual,
    files,
    mkdirSync: () => undefined,
    existsSync: file =>
      files.has(file) ||
      String(file).includes(".serverless_nextjs") ||
      actual.existsSync(file),
    readFileSync: (file, options) =>
      files.has(file) ? files.get(file) : actual.readFileSync(file, options),
    writeFileSync: (file, body) => {
      files.set(file, body);
    }
  };
});

const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const {
  API_PATH,
  apiBehavior,
  configureProductionDistribution,
  deploy,
  rollback
} = require("./production-deploy");

const LAMBDA = "arn:aws:lambda:us-east-1:850335719356:function";
const PAGES = "x2l4ew-l5vb7pd";
const API = "x2l4ew-api";
const OLD_PAGES = `${LAMBDA}:${PAGES}:146`;
const NEW_PAGES = `${LAMBDA}:${PAGES}:149`;
const OLD_API = `${LAMBDA}:${API}:20`;
const NEW_API = `${LAMBDA}:${API}:21`;
const OLD_SHA = `${"A".repeat(43)}=`;
const RELEASE_DIR = path.join(__dirname, "..", ".production-release");
const ZIPS = { [PAGES]: "default-lambda.zip", [API]: "api-lambda.zip" };
const originalEnv = process.env;

let live;
let etag;
let updates;
let loseApiRule;

const copy = value => JSON.parse(JSON.stringify(value));
const zipSha = name =>
  crypto
    .createHash("sha256")
    .update(ZIPS[name])
    .digest("base64");
const findApi = config =>
  config.CacheBehaviors.Items.find(item => item.PathPattern === API_PATH);
const apiArn = config =>
  findApi(config).LambdaFunctionAssociations.Items[0].LambdaFunctionARN;

function withoutApi(config) {
  const next = copy(config);
  const items = next.CacheBehaviors.Items.filter(
    item => item.PathPattern !== API_PATH
  );
  next.CacheBehaviors = { Quantity: items.length, Items: items };
  return next;
}

function pageAssociations() {
  return {
    Quantity: 2,
    Items: ["origin-request", "origin-response"].map(EventType => ({
      LambdaFunctionARN: OLD_PAGES,
      EventType,
      IncludeBody: false
    }))
  };
}

function baseline({ newsletter }) {
  const config = {
    Aliases: { Quantity: 2, Items: ["www.hecmedia.org", "hecmedia.org"] },
    Origins: {
      Quantity: 1,
      Items: [
        {
          Id: "x2l4ew-k0m7umi",
          DomainName: "x2l4ew-k0m7umi.s3.us-east-1.amazonaws.com"
        }
      ]
    },
    DefaultCacheBehavior: {
      TargetOriginId: "x2l4ew-k0m7umi",
      LambdaFunctionAssociations: pageAssociations(),
      MinTTL: 0,
      DefaultTTL: 60,
      MaxTTL: 31536000
    },
    CacheBehaviors: {
      Quantity: 1,
      Items: [
        {
          PathPattern: "_next/data/*",
          TargetOriginId: "x2l4ew-k0m7umi",
          LambdaFunctionAssociations: pageAssociations(),
          MinTTL: 0,
          DefaultTTL: 0,
          MaxTTL: 31536000
        }
      ]
    }
  };
  if (newsletter) {
    // Settings the release does not generate, so a rebuilt rule would differ.
    config.CacheBehaviors.Items.push({
      ...apiBehavior(config.DefaultCacheBehavior, OLD_API),
      Compress: false,
      MaxTTL: 7
    });
    config.CacheBehaviors.Quantity = 2;
  }
  return config;
}

function released(config, oldApi) {
  return configureProductionDistribution(
    config,
    OLD_PAGES,
    oldApi,
    NEW_PAGES,
    NEW_API
  );
}

function lambdaConfig(name, version) {
  const old = version === "146" || version === "20";
  return {
    FunctionArn: `${LAMBDA}:${name}${version ? `:${version}` : ""}`,
    Version: version || "$LATEST",
    Runtime: "nodejs24.x",
    Handler: "index.handler",
    Role: "arn:aws:iam::850335719356:role/x2l4ew-0kb1zus",
    Timeout: 30,
    MemorySize: name === PAGES ? 1536 : 1024,
    PackageType: "Zip",
    State: "Active",
    LastUpdateStatus: "Successful",
    Architectures: ["x86_64"],
    CodeSha256: old ? OLD_SHA : zipSha(name)
  };
}

function simulate(command, args) {
  const option = name => args[args.indexOf(name) + 1];
  if (command === "curl") {
    fs.writeFileSync(option("--output"), "<title>HEC-TV</title>");
    return "";
  }
  if (command === "node") throw new Error("live checks failed");
  const name = option("--function-name");
  switch (`${args[0]} ${args[1]}`) {
    case "cloudfront get-distribution-config":
      return JSON.stringify({ ETag: `E${etag}`, DistributionConfig: live });
    case "cloudfront update-distribution": {
      if (option("--if-match") !== `E${etag}`) throw new Error("stale ETag");
      const file = option("--distribution-config").replace("file://", "");
      live = JSON.parse(fs.readFileSync(file, "utf8"));
      updates.push(copy(live));
      if (loseApiRule) live = withoutApi(live);
      etag += 1;
      return "";
    }
    case "cloudfront create-invalidation":
      return "INVALIDATION\n";
    case "s3api get-bucket-versioning":
      return JSON.stringify({ Status: "Enabled" });
    case "s3api get-object":
      fs.writeFileSync(args[args.length - 1], "old-build");
      return "";
    case "lambda get-function-configuration":
      return JSON.stringify(
        lambdaConfig(
          name,
          args.includes("--qualifier") ? option("--qualifier") : ""
        )
      );
    case "lambda update-function-code":
      return JSON.stringify(lambdaConfig(name, ""));
    case "lambda publish-version":
      return JSON.stringify(lambdaConfig(name, name === PAGES ? "149" : "21"));
    default:
      return "";
  }
}

function authorize(action, oldApi) {
  process.env = {
    ...originalEnv,
    APOLLO_CLIENT_URI: "https://prod-wp.hectv.org/graphql",
    WP_HOST: "https://prod-wp.hectv.org",
    SITE_HOST: "https://hecmedia.org",
    HECMEDIA_NO_SEND_FORMS: "false",
    HECMEDIA_EDGE_API: "true",
    HECMEDIA_DISABLE_IMAGE_OPTIMIZER: "true",
    HECMEDIA_MODERN_WPGRAPHQL: "true",
    RE_CAPTCHA_SITE_KEY: `6L${"a".repeat(38)}`,
    GA_TAGMANAGER_ID: "GTM-57RZPNN",
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_WORKFLOW_REF:
      "ytadvisors/hecmedia/.github/workflows/production-deploy.yml@refs/heads/master",
    GITHUB_ACTOR: "yt-agent-tom-gpt",
    HECMEDIA_PRODUCTION_REQUEST_TASK_ID: "3847",
    DEPLOY_SHA: "a".repeat(40),
    PRODUCTION_CONFIRMATION: `${action} HEC FRONTEND PRODUCTION`,
    EXPECTED_CLOUDFRONT_ETAG: "E1",
    EXPECTED_DEFAULT_LAMBDA_VERSION_ARN: OLD_PAGES,
    EXPECTED_DEFAULT_LAMBDA_CODE_SHA256: OLD_SHA,
    EXPECTED_API_LAMBDA_VERSION_ARN: oldApi
  };
}

function evidence() {
  const bodies = Array.from(fs.files.values()).filter(body =>
    String(body).includes('"rollback_outcome"')
  );
  return JSON.parse(bodies[bodies.length - 1]);
}

beforeEach(() => {
  etag = 1;
  updates = [];
  loseApiRule = false;
  fs.files.clear();
  Object.values(ZIPS).forEach(zip =>
    fs.files.set(path.join(RELEASE_DIR, zip), zip)
  );
  fs.files.set(
    path.join(RELEASE_DIR, "build-metadata.json"),
    JSON.stringify({
      release_sha: "a".repeat(40),
      default_zip_code_sha256: zipSha(PAGES),
      api_zip_code_sha256: zipSha(API)
    })
  );
  execFileSync.mockImplementation(simulate);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  process.env = originalEnv;
  jest.restoreAllMocks();
});

describe("deploy that fails after the switch", () => {
  test("puts the saved newsletter rule back", async () => {
    const before = baseline({ newsletter: true });
    live = copy(before);
    authorize("DEPLOY", OLD_API);

    await expect(deploy()).rejects.toThrow("live checks failed");

    expect(updates).toHaveLength(2);
    expect(apiArn(updates[0])).toBe(NEW_API);
    expect(live.CacheBehaviors).toEqual(before.CacheBehaviors);
    expect(evidence()).toMatchObject({
      outcome: "failed",
      rollback_outcome: "sanitized-authorized-baseline-restored",
      rollback_api_lambda_arn: OLD_API
    });
  });

  test("adds no newsletter rule when there was none", async () => {
    live = baseline({ newsletter: false });
    authorize("DEPLOY", "none");

    await expect(deploy()).rejects.toThrow("live checks failed");

    expect(apiArn(updates[0])).toBe(NEW_API);
    expect(findApi(live)).toBeUndefined();
    expect(evidence().rollback_outcome).toBe(
      "sanitized-authorized-baseline-restored"
    );
  });

  test("reports a failed rollback when the rule does not come back", async () => {
    live = baseline({ newsletter: true });
    loseApiRule = true;
    authorize("DEPLOY", OLD_API);

    await expect(deploy()).rejects.toThrow("live checks failed");

    expect(evidence().rollback_outcome).toBe("rollback-failed");
  });
});

describe("manual rollback", () => {
  test("returns the newsletter to the authorized version", () => {
    live = released(baseline({ newsletter: true }), OLD_API);
    authorize("ROLLBACK", OLD_API);

    expect(rollback().rollback_outcome).toBe(
      "sanitized-authorized-baseline-restored"
    );
    expect(apiArn(live)).toBe(OLD_API);
  });

  test("rebuilds a newsletter rule that is missing", () => {
    live = withoutApi(released(baseline({ newsletter: true }), OLD_API));
    authorize("ROLLBACK", OLD_API);

    rollback();

    expect(apiArn(live)).toBe(OLD_API);
  });

  test("leaves no newsletter rule when the baseline had none", () => {
    live = released(baseline({ newsletter: false }), "none");
    authorize("ROLLBACK", "none");

    rollback();

    expect(findApi(live)).toBeUndefined();
  });

  test("changes nothing when the newsletter version is blank", () => {
    live = released(baseline({ newsletter: true }), OLD_API);
    authorize("ROLLBACK", "");

    expect(() => rollback()).toThrow("Expected a published version");
    expect(updates).toHaveLength(0);
  });
});
