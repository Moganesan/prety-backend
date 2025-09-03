INSERT INTO "Template" (
    id,
    name,
    "displayName",
    description,
    "s3Bucket",
    "s3Key",
    "category",
    tags,   
    "isActive",
    "createdAt",
    "updatedAt"
) VALUES (
    'tpl_vite_react_ts',
    'vite-react-ts',
    'Vite + React + TypeScript',
    'Starter template for Vite + React + TypeScript projects',
    'pretty-templates',
    'vite-react-ts-template.zip',
    'React',
    ARRAY['react', 'typescript', 'vite'],
    TRUE,
    now(),
    now()
)