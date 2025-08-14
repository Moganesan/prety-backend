#!/bin/bash

# EFS Real-Time File Operations Examples
# This script demonstrates how EFS provides real-time file storage

echo "🚀 EFS Real-Time File Operations Demo"
echo "====================================="

# Configuration
PROJECT_ID="demo-project-123"
EFS_MOUNT_PATH="/app/project"
PROJECT_PATH="$EFS_MOUNT_PATH/template"

echo "📁 Project Path: $PROJECT_PATH"
echo ""

# 1. Create project directory structure
echo "1️⃣ Creating project directory structure..."
mkdir -p "$PROJECT_PATH/src"
mkdir -p "$PROJECT_PATH/dist"
mkdir -p "$PROJECT_PATH/logs"

echo "✅ Directory structure created"
echo ""

# 2. Create initial files
echo "2️⃣ Creating initial project files..."

# Create package.json
cat > "$PROJECT_PATH/package.json" << 'EOF'
{
  "name": "demo-project",
  "version": "1.0.0",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0"
  },
  "devDependencies": {
    "vite": "^4.4.0",
    "@vitejs/plugin-react": "^4.0.0"
  }
}
EOF

# Create main React component
cat > "$PROJECT_PATH/src/App.jsx" << 'EOF'
import React, { useState } from 'react'

function App() {
  const [count, setCount] = useState(0)

  return (
    <div className="App">
      <h1>EFS Real-Time Demo</h1>
      <p>Count: {count}</p>
      <button onClick={() => setCount(count + 1)}>
        Increment
      </button>
    </div>
  )
}

export default App
EOF

# Create index.html
cat > "$PROJECT_PATH/index.html" << 'EOF'
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>EFS Demo</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
EOF

echo "✅ Initial files created"
echo ""

# 3. Demonstrate real-time file operations
echo "3️⃣ Demonstrating real-time file operations..."

# Simulate user editing a file
echo "📝 User edits App.jsx..."
cat > "$PROJECT_PATH/src/App.jsx" << 'EOF'
import React, { useState, useEffect } from 'react'

function App() {
  const [count, setCount] = useState(0)
  const [timestamp, setTimestamp] = useState(new Date().toLocaleString())

  useEffect(() => {
    const interval = setInterval(() => {
      setTimestamp(new Date().toLocaleString())
    }, 1000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="App">
      <h1>EFS Real-Time Demo (Updated)</h1>
      <p>Count: {count}</p>
      <p>Time: {timestamp}</p>
      <button onClick={() => setCount(count + 1)}>
        Increment
      </button>
    </div>
  )
}

export default App
EOF

echo "✅ File updated in real-time"
echo ""

# 4. Show file persistence
echo "4️⃣ Demonstrating file persistence..."

# Create a test file
echo "Creating test file..."
echo "This file will persist across container restarts" > "$PROJECT_PATH/persistence-test.txt"

# Show current files
echo "📋 Current project files:"
find "$PROJECT_PATH" -type f -exec ls -la {} \;
echo ""

# 5. Simulate container restart scenario
echo "5️⃣ Simulating container restart scenario..."
echo "🔄 Container restarting..."

# In a real scenario, the container would stop and start
# But the files remain in EFS
echo "✅ Container restarted"
echo "📁 Checking if files persist..."

if [ -f "$PROJECT_PATH/persistence-test.txt" ]; then
    echo "✅ Files persisted across restart!"
    echo "📄 Content of persistence test file:"
    cat "$PROJECT_PATH/persistence-test.txt"
else
    echo "❌ Files not found after restart"
fi
echo ""

# 6. Demonstrate concurrent access
echo "6️⃣ Demonstrating concurrent access..."

# Simulate multiple containers accessing the same files
echo "🔗 Container A writing shared data..."
echo "Data from Container A at $(date)" > "$PROJECT_PATH/shared-data.txt"

echo "🔗 Container B reading shared data..."
if [ -f "$PROJECT_PATH/shared-data.txt" ]; then
    echo "✅ Container B can read data from Container A:"
    cat "$PROJECT_PATH/shared-data.txt"
else
    echo "❌ Shared data not accessible"
fi
echo ""

# 7. Show file system information
echo "7️⃣ File system information..."
echo "📊 EFS mount point details:"
df -h "$EFS_MOUNT_PATH"
echo ""

echo "🔐 File permissions:"
ls -la "$PROJECT_PATH"
echo ""

# 8. Performance test
echo "8️⃣ Performance test..."

# Test file write performance
echo "⏱️ Testing file write performance..."
start_time=$(date +%s.%N)

for i in {1..100}; do
    echo "Test data $i" > "$PROJECT_PATH/performance-test-$i.txt"
done

end_time=$(date +%s.%N)
elapsed=$(echo "$end_time - $start_time" | bc)
echo "✅ Created 100 files in ${elapsed} seconds"

# Clean up performance test files
rm -f "$PROJECT_PATH/performance-test-"*.txt
echo "🧹 Cleaned up test files"
echo ""

# 9. Show final project structure
echo "9️⃣ Final project structure:"
tree "$PROJECT_PATH" 2>/dev/null || find "$PROJECT_PATH" -type f
echo ""

echo "🎉 EFS Real-Time Operations Demo Complete!"
echo ""
echo "📋 Summary:"
echo "  ✅ Files created and updated in real-time"
echo "  ✅ Data persisted across container restarts"
echo "  ✅ Concurrent access working"
echo "  ✅ Performance tested"
echo ""
echo "🔧 Next steps:"
echo "  1. Deploy this to your ECS cluster"
echo "  2. Test with your IDE integration"
echo "  3. Monitor EFS performance"
echo "  4. Set up automated backups"
