# HICORE | Vercel frontend
Step 2 of 3. Extract HICORE_Frontend_Vercel.zip into its own directory. Open a terminal in the directory containing index.html. The API proxy, JavaScript, styles and the six-machine replay are included. Only this directory belongs in the Vercel project.

## Deploy the website from the PC

1. Open the existing HICORE project in Vercel → Settings → Environment Variables. Keep HICORE_V9_API_URL and HICORE_V9_TOKEN under their original names, even with the newer worker. Set both for Production and Preview if testing a preview. The URL is the HTTPS API Gateway base including any named stage, without /machines. The token is the existing raw API bearer token, never the IAM secret or the TokenHash. The raw token cannot be recovered from the hash.
2. Use the same project. The deployed root must contain index.html, api/data.js, app.js, replay.js, package.json and vercel.json. Use Other as framework, no build command or custom output directory. For Git deployment, replace the web files in the existing frontend root and deploy the commit. Do not upload the whole PC kit to the frontend project.
3. Alternatively, on a PC with Node.js and npm, run the commands below inside the extracted web folder. Link to the existing project and choose the current folder as project root. These commands assume the Vercel project has no separate nested root configured. For a monorepo use the existing Git root setup instead.

~~~bash
npx vercel login
npx vercel link
npx vercel
~~~

4. Check the preview deployment at /api/data?kind=forecast&machine=sim-01. A JSON object with machine_id indicates the proxy reached AWS. UNAVAILABLE can be expected before publishing. A 503 indicates missing environment variables. A 502 warrants checking the API base URL, stage, bearer token, region and AWS response. Redeploy after environment variable changes.
5. Deploy production after testing the preview.

~~~bash
npx vercel --prod
~~~

6. Open the production URL and choose Connected fleet. Remove ?preview=1. Opening an HTML file directly runs the embedded replay. The role menu does not enforce access control. Use synthetic demonstration data only and restrict site access before using sensitive telemetry.

## Verify
After the separate PC sender starts, check the forecast URL again. Look for SUCCESS, model_version v13-sim-service-hours and a recent generated_at. The four connected IDs are sim-01, sim-02, sim-03 and mvp-01. The six-machine replay works without AWS. The sender and the replay use different default scenarios for machine 3.

## References

- [AWS IoT HTTPS Publish](https://docs.aws.amazon.com/iot/latest/developerguide/http.html)
- [AWS signing troubleshooting](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-troubleshooting.html)
- [AWS IoT DynamoDBv2](https://docs.aws.amazon.com/iot/latest/developerguide/dynamodb-v2-rule-action.html)
- [Vercel project linking](https://vercel.com/docs/cli/link)
- [Vercel environment variables](https://vercel.com/docs/environment-variables)
- [Vercel deployments](https://vercel.com/docs/cli/deploy)

