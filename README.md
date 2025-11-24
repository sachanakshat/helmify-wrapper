# Helmify Wrapper API

A local wrapper service that provides a safe REST API interface between the Helmify web application and your local Minikube cluster. This wrapper handles all `kubectl` and `helm` commands, keeping your Kubernetes credentials secure while allowing browser-based deployment.

## Features

- 🚀 Deploy Helm charts to Minikube from the browser
- 📊 Get cluster status and health information
- 📦 View Kubernetes resources in YAML format
- 🔒 Secure local-only access (runs on localhost)
- ⚡ Fast and lightweight Node.js service

## Prerequisites

Before running the wrapper, ensure you have:

- **Node.js 18+** installed
- **Minikube** installed and running
- **kubectl** configured to use Minikube
- **Helm 3.x** installed

### Verify Prerequisites

```bash
# Check Node.js version
node --version  # Should be 18.0.0 or higher

# Check Minikube status
minikube status

# Verify kubectl is configured
kubectl config current-context  # Should show minikube

# Check Helm version
helm version  # Should be v3.x
```

## Installation

1. **Extract or clone the wrapper**

   If you received this as a package:
   ```bash
   tar -xzf helmify-wrapper.tar.gz
   cd helmify-wrapper
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Configure environment variables**

   Copy the example environment file:
   ```bash
   cp .env.example .env
   ```

   Edit `.env` if needed (defaults are usually fine):
   ```env
   PORT=8080
   MINIKUBE_PROFILE=minikube
   LOG_LEVEL=info
   ```

## Usage

### Start the Wrapper API

```bash
npm start
```

The API will start on `http://localhost:8080` by default.

### Development Mode (with auto-reload)

```bash
npm run dev
```

### Verify It's Running

```bash
curl http://localhost:8080/health
```

You should see:
```json
{
  "status": "ok",
  "service": "helmify-wrapper",
  "port": 8080
}
```

## API Endpoints

### `GET /health`

Health check endpoint to verify the service is running.

**Response:**
```json
{
  "status": "ok",
  "service": "helmify-wrapper",
  "port": 8080
}
```

### `POST /deploy`

Deploy Helm charts to Minikube.

**Request Body:**
```json
{
  "charts": [
    {
      "name": "my-service",
      "files": {
        "Chart.yaml": "...",
        "values.yaml": "...",
        "templates/deployment.yaml": "..."
      }
    }
  ]
}
```

**Response:**
```json
{
  "message": "All charts deployed successfully",
  "results": [
    {
      "name": "my-service",
      "success": true,
      "message": "Chart my-service deployed successfully",
      "output": "..."
    }
  ]
}
```

### `GET /status`

Get current Minikube cluster status, nodes, namespaces, deployments, and Helm releases.

**Response:**
```json
{
  "minikube": { ... },
  "nodes": { ... },
  "namespaces": { ... },
  "deployments": { ... },
  "helmReleases": [ ... ],
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

### `GET /resources`

Get all Kubernetes resources in YAML format (equivalent to `kubectl get all -o yaml`).

**Query Parameters:**
- `namespace` (optional): Filter by namespace

**Response:**
```json
{
  "yaml": "apiVersion: v1\nkind: Pod\n...",
  "raw": "...",
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

### `GET /resources/:type/:name`

Get a specific Kubernetes resource by type and name.

**Parameters:**
- `type`: Resource type (e.g., `pod`, `deployment`, `service`)
- `name`: Resource name

**Query Parameters:**
- `namespace` (optional): Namespace of the resource

**Response:**
```json
{
  "yaml": "apiVersion: v1\nkind: Pod\n...",
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

## Integration with Helmify Web App

Once the wrapper is running, you can use it from the Helmify web application:

1. Navigate to the **Playground** page in Helmify
2. The app will automatically connect to `http://localhost:8080`
3. Use the deployment buttons to interact with your Minikube cluster

## Security Notes

⚠️ **Important Security Considerations:**

- The wrapper API runs on **localhost only** and should **never** be exposed to the internet
- It executes `kubectl` and `helm` commands with your local user's permissions
- Only run this wrapper on trusted machines
- The API accepts file uploads - ensure your network is secure

## Troubleshooting

### Wrapper won't start

- Check if port 8080 is already in use: `lsof -i :8080`
- Verify Node.js version: `node --version` (needs 18+)
- Check for missing dependencies: `npm install`

### Deployment fails

- Verify Minikube is running: `minikube status`
- Check kubectl context: `kubectl config current-context`
- Ensure Helm is installed: `helm version`
- Check wrapper logs for detailed error messages

### Can't connect from browser

- Verify wrapper is running: `curl http://localhost:8080/health`
- Check browser console for CORS errors (shouldn't happen with CORS enabled)
- Ensure you're accessing from `localhost` (not `127.0.0.1` or external IP)

### Resources not showing

- Verify Minikube cluster is healthy: `kubectl get nodes`
- Check if resources exist: `kubectl get all --all-namespaces`
- Review wrapper API logs for errors

## Development

### Project Structure

```
helmify-wrapper/
├── src/
│   └── index.js          # Main API server
├── .env.example          # Environment variables template
├── .gitignore           # Git ignore rules
├── package.json         # Dependencies and scripts
└── README.md           # This file
```

### Adding New Endpoints

To add new endpoints, edit `src/index.js` and add new route handlers following the Express.js pattern:

```javascript
app.get('/your-endpoint', async (req, res) => {
  try {
    // Your logic here
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
```

## License

MIT

## Support

For issues or questions:
1. Check the troubleshooting section above
2. Review the Helmify Guides page in the web app
3. Check wrapper API logs for detailed error messages

