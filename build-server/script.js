const { exec } = require('child_process')
const path = require('path')
const fs = require('fs')
const {S3Client , PutObjectCommand} = require('@aws-sdk/client-s3')
const mime = require('mime-types')
const Redis = require('ioredis')



const publisher = new Redis('rediss://default:AVNS_hMZxVSN5taC98O5jpKF@valkey-3fe376d1-vercel.k.aivencloud.com:12522')

const s3Client = new S3Client({
    region:'eu-north-1',
    credentials:{
        accessKeyId : '**',
        secretAccessKey:'**'
    }
})

const PROJECT_ID = process.env.PROJECT_ID

function publishLog(log) {
    publisher.publish(`logs:${PROJECT_ID}`,JSON.stringify({ log }))
}

async function init() {
    console.log('Executing script.js')
    publishLog('Build Started....')
    const outDirPath = path.join(__dirname,'output')

    const p = exec(`cd ${outDirPath} && npm install && npm run build`)

    p.stdout.on('data',function(data){
        console.log(data.toString())
        publishLog(data.toString())
    }) 

    p.stdout.on('error',function(data){
        console.log('Error',data.toString())
        publishLog(`error : ${data.toString()}`)
    }) 

    p.on('close',async function() {
        console.log('Build Complete')
        publishLog(`Build Complete`)
        const distFolderPath = path.join(__dirname,'output','dist')
        const distFolderContents = fs.readdirSync(distFolderPath,{recursive : true})
        
        publishLog(`Starting to Upload`)
        for(const file of distFolderContents) {
            const filePath = path.join(distFolderPath,file)
            if(fs.lstatSync(filePath).isDirectory()) {
                continue;
            }

            console.log('Uploading',filePath)
            publishLog(`Uploading ${file}`)

            const command = new PutObjectCommand({
                Bucket:'vercel-demo-1',
                Key:`__outputs/${PROJECT_ID}/${file}`,
                Body:fs.createReadStream(filePath),
                ContentType:mime.lookup(filePath)
            })

            await s3Client.send(command)
            publishLog(`Uploaded ${file}`)
            console.log('Uploaded',filePath)
        }

        publishLog(`Done`)
        console.log('Done!!')
    })
}

init()