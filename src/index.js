import express from 'express';
import cors from 'cors';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import dotenv from 'dotenv';

dotenv.config();

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8080;
const MINIKUBE_PROFILE = process.env.MINIKUBE_PROFILE || 'minikube';

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Helper function to execute shell commands
async function execCommand(command, options = {}) {
  try {
    const { stdout, stderr } = await execAsync(command, {
      ...options,
      env: { ...process.env, ...options.env },
    });
    return { success: true, stdout, stderr };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      stdout: error.stdout || '',
      stderr: error.stderr || '',
    };
  }
}

// Helper function to safely parse JSON
function safeJsonParse(jsonString, fallback = null) {
  try {
    if (!jsonString || typeof jsonString !== 'string' || jsonString.trim() === '') {
      return fallback;
    }
    const trimmed = jsonString.trim();
    // Check if it looks like JSON (starts with { or [)
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
      return fallback;
    }
    return JSON.parse(trimmed);
  } catch (error) {
    console.warn('Failed to parse JSON:', error.message, 'Raw output (first 200 chars):', jsonString.substring(0, 200));
    return fallback;
  }
}

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'helmify-wrapper', port: PORT });
});

// Deploy Helm charts to Minikube
app.post('/deploy', async (req, res) => {
  try {
    const { charts } = req.body;

    if (!charts || !Array.isArray(charts) || charts.length === 0) {
      return res.status(400).json({
        error: 'Invalid request: charts array is required',
      });
    }

    // Create temporary directory for charts
    const tempDir = path.join(__dirname, '../temp', `deploy-${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });

    const deploymentResults = [];

    for (const chart of charts) {
      const { name, files } = chart;

      if (!name || !files) {
        deploymentResults.push({
          name: name || 'unknown',
          success: false,
          error: 'Chart name and files are required',
        });
        continue;
      }

      try {
        // Create chart directory structure
        const chartDir = path.join(tempDir, name);
        await fs.mkdir(chartDir, { recursive: true });

        // Write chart files
        for (const [filePath, content] of Object.entries(files)) {
          const fullPath = path.join(chartDir, filePath);
          const dir = path.dirname(fullPath);
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(fullPath, content, 'utf8');
        }

        // Check if Chart.yaml exists
        const chartYamlPath = path.join(chartDir, 'Chart.yaml');
        const chartYamlExists = await fs
          .access(chartYamlPath)
          .then(() => true)
          .catch(() => false);

        if (!chartYamlExists) {
          deploymentResults.push({
            name,
            success: false,
            error: 'Chart.yaml not found in chart files',
          });
          continue;
        }

        // Package the chart
        const packageResult = await execCommand(
          `helm package ${chartDir} -d ${tempDir}`,
          { cwd: tempDir }
        );

        if (!packageResult.success) {
          deploymentResults.push({
            name,
            success: false,
            error: `Failed to package chart: ${packageResult.stderr}`,
          });
          continue;
        }

        // Find the packaged chart file
        const packageFiles = await fs.readdir(tempDir);
        const tgzFile = packageFiles.find((f) => f.endsWith('.tgz'));

        if (!tgzFile) {
          deploymentResults.push({
            name,
            success: false,
            error: 'Failed to find packaged chart file',
          });
          continue;
        }

        // Install/Upgrade the chart using Helm
        const installResult = await execCommand(
          `helm upgrade --install ${name} ${path.join(tempDir, tgzFile)} --namespace default --create-namespace`,
          {
            env: {
              KUBECONFIG: process.env.KUBECONFIG || '',
            },
          }
        );

        if (installResult.success) {
          deploymentResults.push({
            name,
            success: true,
            message: `Chart ${name} deployed successfully`,
            output: installResult.stdout,
          });
        } else {
          deploymentResults.push({
            name,
            success: false,
            error: installResult.stderr || installResult.error,
          });
        }
      } catch (error) {
        deploymentResults.push({
          name,
          success: false,
          error: error.message,
        });
      }
    }

    // Cleanup temp directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch (cleanupError) {
      console.warn('Failed to cleanup temp directory:', cleanupError);
    }

    const allSuccess = deploymentResults.every((r) => r.success);
    res.status(allSuccess ? 200 : 207).json({
      message: allSuccess
        ? 'All charts deployed successfully'
        : 'Some charts failed to deploy',
      results: deploymentResults,
    });
  } catch (error) {
    console.error('Deployment error:', error);
    res.status(500).json({
      error: 'Internal server error',
      message: error.message,
    });
  }
});

// Get cluster status
app.get('/status', async (req, res) => {
  try {
    // Check Minikube status
    const minikubeStatus = await execCommand(`minikube status -p ${MINIKUBE_PROFILE} --format json`);

    // Get node status
    const nodeStatus = await execCommand('kubectl get nodes -o json');

    // Get all namespaces
    const namespaces = await execCommand('kubectl get namespaces -o json');

    // Get deployments
    const deployments = await execCommand('kubectl get deployments --all-namespaces -o json');

    // Get Helm releases - try JSON first, fallback to table format if JSON not supported
    let helmReleases = await execCommand('helm list --all-namespaces -o json');
    let helmReleasesData = [];
    
    if (helmReleases.success && helmReleases.stdout) {
      const parsed = safeJsonParse(helmReleases.stdout, null);
      if (parsed !== null && Array.isArray(parsed)) {
        helmReleasesData = parsed;
      } else {
        // If JSON parsing failed or not an array, try getting table format
        const helmTable = await execCommand('helm list --all-namespaces');
        if (helmTable.success && helmTable.stdout) {
          helmReleasesData = { format: 'table', output: helmTable.stdout };
        } else {
          helmReleasesData = { error: helmTable.error || helmTable.stderr || 'Failed to get Helm releases' };
        }
      }
    } else {
      // If helm list -o json failed, try table format
      const helmTable = await execCommand('helm list --all-namespaces');
      if (helmTable.success && helmTable.stdout) {
        helmReleasesData = { format: 'table', output: helmTable.stdout };
      } else {
        helmReleasesData = { error: helmReleases.error || helmReleases.stderr || 'Failed to get Helm releases' };
      }
    }

    res.json({
      minikube: minikubeStatus.success
        ? safeJsonParse(minikubeStatus.stdout, { error: 'Failed to parse minikube status' })
        : { error: minikubeStatus.error || minikubeStatus.stderr || 'Minikube status check failed' },
      nodes: nodeStatus.success
        ? safeJsonParse(nodeStatus.stdout, null)
        : { error: nodeStatus.error || nodeStatus.stderr || 'Failed to get nodes' },
      namespaces: namespaces.success
        ? safeJsonParse(namespaces.stdout, null)
        : { error: namespaces.error || namespaces.stderr || 'Failed to get namespaces' },
      deployments: deployments.success
        ? safeJsonParse(deployments.stdout, null)
        : { error: deployments.error || deployments.stderr || 'Failed to get deployments' },
      helmReleases: helmReleasesData,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Status check error:', error);
    res.status(500).json({
      error: 'Failed to get cluster status',
      message: error.message,
    });
  }
});

// Get all resources in YAML format
app.get('/resources', async (req, res) => {
  try {
    const { namespace, resourceType } = req.query;

    let command = 'kubectl get all';
    if (namespace) {
      command += ` -n ${namespace}`;
    } else {
      command += ' --all-namespaces';
    }
    command += ' -o yaml';

    const result = await execCommand(command);

    if (!result.success) {
      return res.status(500).json({
        error: 'Failed to get resources',
        message: result.stderr || result.error,
      });
    }

    // Parse and beautify YAML
    try {
      const parsed = yaml.load(result.stdout);
      const beautified = yaml.dump(parsed, {
        indent: 2,
        lineWidth: -1,
        noRefs: true,
      });

      res.json({
        yaml: beautified,
        raw: result.stdout,
        timestamp: new Date().toISOString(),
      });
    } catch (yamlError) {
      // If YAML parsing fails, return raw output
      res.json({
        yaml: result.stdout,
        raw: result.stdout,
        timestamp: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.error('Resources fetch error:', error);
    res.status(500).json({
      error: 'Failed to get resources',
      message: error.message,
    });
  }
});

// Execute arbitrary kubectl/helm commands
app.post('/execute', async (req, res) => {
  try {
    const { command } = req.body;

    if (!command || typeof command !== 'string') {
      return res.status(400).json({
        error: 'Command is required and must be a string',
      });
    }

    // Security: Only allow kubectl and helm commands
    const trimmedCommand = command.trim();
    if (!trimmedCommand.startsWith('kubectl ') && !trimmedCommand.startsWith('helm ')) {
      return res.status(400).json({
        error: 'Only kubectl and helm commands are allowed',
      });
    }

    // Execute the command
    const result = await execCommand(trimmedCommand);

    if (result.success) {
      res.json({
        success: true,
        output: result.stdout,
        stderr: result.stderr || '',
      });
    } else {
      res.status(500).json({
        success: false,
        error: result.stderr || result.error || 'Command failed',
        output: result.stdout || '',
      });
    }
  } catch (error) {
    console.error('Command execution error:', error);
    res.status(500).json({
      error: 'Failed to execute command',
      message: error.message,
    });
  }
});

// Get specific resource by type and name
app.get('/resources/:type/:name', async (req, res) => {
  try {
    const { type, name } = req.params;
    const { namespace } = req.query;

    let command = `kubectl get ${type} ${name}`;
    if (namespace) {
      command += ` -n ${namespace}`;
    }
    command += ' -o yaml';

    const result = await execCommand(command);

    if (!result.success) {
      return res.status(404).json({
        error: 'Resource not found',
        message: result.stderr || result.error,
      });
    }

    res.json({
      yaml: result.stdout,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Resource fetch error:', error);
    res.status(500).json({
      error: 'Failed to get resource',
      message: error.message,
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message,
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Helmify Wrapper API running on http://localhost:${PORT}`);
  console.log(`📦 Minikube profile: ${MINIKUBE_PROFILE}`);
  console.log(`💡 Health check: http://localhost:${PORT}/health`);
});

