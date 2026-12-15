# Local classroom instance only. A new, isolated database per run.
param([switch]$Smoke)
$ErrorActionPreference='Stop'
$jar=Join-Path $PSScriptRoot 'xunwu-demo-4.3.0.jar'
if(!(Test-Path $jar)){$jar=Join-Path $PSScriptRoot 'release/xunwu-demo-4.3.0.jar'}
if(!(Test-Path $jar)){throw 'Missing xunwu-demo-4.3.0.jar'}
foreach($port in 36430,18430){
 $test=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
 try{$test.Start()}finally{$test.Stop()}
}
$java=if(Test-Path "$HOME\.jdks\openjdk-17.0.2\bin\java.exe"){"$HOME\.jdks\openjdk-17.0.2\bin\java.exe"}else{(Get-Command java.exe).Source}
$mysql=(Get-Command mysqld.exe).Source
$dir=Join-Path $env:TEMP ("xunwu-class-"+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $dir | Out-Null
Push-Location $dir
$rootPass=[guid]::NewGuid().ToString('N')+'Az9!'
$pass=[guid]::NewGuid().ToString('N')+'Az9!'
$view='View'+(Get-Random -Minimum 100000 -Maximum 999999)+'!'
$site='Demo'+(Get-Random -Minimum 100000 -Maximum 999999)+'!'
$admin='Teach'+(Get-Random -Minimum 100000 -Maximum 999999)+'!'
try{
 $init=Start-Process $mysql -ArgumentList '--no-defaults','--initialize-insecure',("--datadir=`"$dir\data`""),'--console' -WindowStyle Hidden -PassThru -Wait -RedirectStandardError init.log
 if($init.ExitCode){throw "Initialization failed. See $dir\init.log"}
 @"
ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPass';
CREATE USER 'runner'@'127.0.0.1' IDENTIFIED BY '$rootPass';
GRANT SHUTDOWN ON *.* TO 'runner'@'127.0.0.1';
CREATE DATABASE xunwu_class CHARACTER SET utf8mb4;
CREATE USER 'classapp'@'127.0.0.1' IDENTIFIED BY '$pass';
GRANT ALL ON xunwu_class.* TO 'classapp'@'127.0.0.1';
CREATE USER 'viewer'@'127.0.0.1' IDENTIFIED BY '$view';
GRANT SELECT ON xunwu_class.* TO 'viewer'@'127.0.0.1';
"@ | Set-Content init.sql -Encoding ascii
 $db=Start-Process $mysql -ArgumentList '--no-defaults',("--datadir=`"$dir\data`""),("--init-file=`"$dir\init.sql`""),'--port=36430','--bind-address=127.0.0.1','--mysqlx=OFF','--skip-name-resolve' -WindowStyle Hidden -PassThru
 $env:MYSQL_PWD=$rootPass
 $opts=@('--no-defaults','--host=127.0.0.1','--port=36430','-urunner')
 for($i=0;$i -lt 25;$i++){Start-Sleep 1;if($db.HasExited){throw "MySQL failed. See $dir\data"};try{if(mysql @opts -N -e 'select 1' 2>$null){break}}catch{}}
 if($i -eq 25){throw 'Database timeout'}
 Clear-Content -LiteralPath "$dir\init.sql"
 $env:DB_URL='jdbc:mysql://127.0.0.1:36430/xunwu_class?allowPublicKeyRetrieval=true&useSSL=false&serverTimezone=Asia/Shanghai'
 $env:DB_USER='classapp';$env:DB_PASSWORD=$pass
 $env:XUNWU_SEED_DEMO='true';$env:XUNWU_ADMIN_PASSWORD=$admin;$env:XUNWU_DEMO_PASSWORD=$site
 $env:MYSQL_PWD=$null
 $app=Start-Process $java -ArgumentList '-jar',("`"$jar`""),'--server.address=127.0.0.1','--server.port=18430','--xunwu.ship-seconds=120','--xunwu.receipt-seconds=60','--xunwu.order-ttl-seconds=60','--xunwu.expiry-scan-ms=1000' -WindowStyle Hidden -RedirectStandardOutput app.log -RedirectStandardError errors.log -PassThru
 for($i=0;$i -lt 60;$i++){Start-Sleep 1;if($app.HasExited){throw "Website failed. See $dir\app.log"};try{if(Invoke-RestMethod 'http://127.0.0.1:18430/api/auth/session'){break}}catch{}}
 if($i -eq 60){throw 'Website timeout'}
 $env:MYSQL_PWD=$view
 for($i=0;$i -lt 30;$i++){if([int](mysql --no-defaults --host=127.0.0.1 --port=36430 -uviewer xunwu_class -N -e "SELECT COUNT(*) FROM products") -gt 0){break};Start-Sleep 1}
 if($i -eq 30){throw "Demo seed unavailable"}
 mysql --no-defaults --host=127.0.0.1 --port=36430 -uviewer xunwu_class -e 'SELECT COUNT(*) AS products FROM products; SELECT COUNT(*) AS offers FROM offers;'
 if($LASTEXITCODE){throw 'Viewer check failed'}
 if(!$Smoke){
 Write-Host "Website http://127.0.0.1:18430  Buyer 19900000001 Seller 19900000002 Password $site"
 Write-Host "Admin admin01 Password $admin"
 Write-Host "Navicat 127.0.0.1:36430 Database xunwu_class User viewer Password $view"
 Write-Host "Data $dir"
 Read-Host 'Press Enter to stop this demo'
 }
}finally{
 if($app -and !$app.HasExited){$app.Kill();$app.WaitForExit()}
 if($db -and !$db.HasExited){$env:MYSQL_PWD=$rootPass;mysqladmin @opts shutdown}
 $env:MYSQL_PWD=$null
 Pop-Location
}

