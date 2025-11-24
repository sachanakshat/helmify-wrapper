# Quick Start Guide

## 1. Install Dependencies

```bash
cd helmify-wrapper
npm install
```

## 2. Configure (Optional)

```bash
cp .env.example .env
# Edit .env if needed (defaults work for most setups)
```

## 3. Start Minikube

```bash
minikube start
```

## 4. Start the Wrapper

```bash
npm start
```

You should see:
```
🚀 Helmify Wrapper API running on http://localhost:8080
📦 Minikube profile: minikube
💡 Health check: http://localhost:8080/health
```

## 5. Test the Connection

In another terminal:
```bash
curl http://localhost:8080/health
```

## 6. Use from Helmify Web App

1. Open the Helmify web application
2. Navigate to the **Playground** page
3. The app will automatically connect to the wrapper API
4. Click "Deploy to Minikube" to deploy your generated charts

## Troubleshooting

- **Port already in use**: Change `PORT` in `.env` or stop the service using port 8080
- **Minikube not found**: Make sure Minikube is installed and in your PATH
- **kubectl errors**: Verify `kubectl config current-context` shows `minikube`
- **Helm errors**: Ensure Helm 3.x is installed: `helm version`
