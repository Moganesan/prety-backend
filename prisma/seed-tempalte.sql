INSERT INTO "Template" (
    name,
    displayName,
    description,
    s3Bucket,
    s3Key,
    category,
    tags,   
    isActive,
) VALUES (
    'vite-react-ts',
    'Vite + React + TypeScript',
    'Starter template for Vite + React + TypeScript projects',
    'pretty-templates',
    'vite-react-ts.zip',
    'React',
    ARRAY['react', 'typescript', 'vite'],
    TRUE
);
